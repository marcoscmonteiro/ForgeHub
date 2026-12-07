import { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } from "electron";
import { ChildProcess, spawn, spawnSync } from "child_process";
import fs from "fs";
import http from "http";
import path from "path";

const isDev = process.env.NODE_ENV === "development";
const BACKEND_URL = "http://127.0.0.1:8484";

let backendProc: ChildProcess | null = null;
let win: BrowserWindow | null = null;

function parseCliDataDir(argv: string[]): string {
  let raw = "";
  const args = argv.slice(1);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("--data-dir=")) {
      raw = arg.slice("--data-dir=".length);
    } else if (arg === "--data-dir" && i + 1 < args.length) {
      raw = args[++i];
    }
  }
  raw = raw.trim().replace(/^["']+|["']+$/g, "");
  if (!raw) return "";
  // Relative paths in portable builds should resolve against the real launch dir.
  if (!path.isAbsolute(raw) && !raw.startsWith("~") && !/^%[^%]+%/.test(raw)) {
    const baseDir = process.env.PORTABLE_EXECUTABLE_DIR || process.cwd();
    return path.resolve(baseDir, raw);
  }
  return raw;
}

const cliDataDir = parseCliDataDir(process.argv);

function findIcon(): string | undefined {
  const names =
    process.platform === "win32"
      ? ["icon.ico", "icon.png"]
      : process.platform === "darwin"
        ? ["icon.icns", "icon.png"]
        : ["icon.png"];
  for (const name of names) {
    const candidates = [
      path.join(__dirname, "..", "..", "icons", name),
      path.join(process.resourcesPath, "icons", name),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

function findBackendBinary(): string | null {
  const binName = process.platform === "win32" ? "forgehub-backend.exe" : "forgehub-backend";
  const candidates = [
    path.join(process.resourcesPath, "forgehub-backend", binName),
    path.join(process.resourcesPath, binName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function stopBackend(): void {
  const proc = backendProc;
  backendProc = null;
  if (!proc || proc.killed) return;
  if (process.platform === "win32" && proc.pid) {
    try {
      spawnSync("taskkill", ["/pid", String(proc.pid), "/t", "/f"], {
        stdio: "ignore",
        windowsHide: true,
      });
      return;
    } catch {
      // Fall through to standard kill
    }
  }
  proc.kill();
}

function pingBackend(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`${BACKEND_URL}/wildcards`, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

function backendStatus(msg: string) {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
    win.webContents.send("backend-status", msg);
  }
}

function fetchBackendConfig(): Promise<{ data_dir?: string } | null> {
  return new Promise((resolve) => {
    const req = http.get(`${BACKEND_URL}/config`, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        resolve(null);
        return;
      }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        try {
          resolve(JSON.parse(body));
        } catch {
          resolve(null);
        }
      });
    });
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(null);
    });
    req.on("error", () => resolve(null));
  });
}

function normalizePathForCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

async function startBackend(): Promise<void> {
  // Reuse an already-running backend (dev workflow, manual start.sh, or a
  // previous launch that left one behind).
  if (await pingBackend()) {
    if (cliDataDir) {
      const cfg = await fetchBackendConfig();
      if (cfg?.data_dir && normalizePathForCompare(cfg.data_dir) !== normalizePathForCompare(cliDataDir)) {
        const msg = `Backend already running with data_dir '${cfg.data_dir}' (ignoring --data-dir '${cliDataDir}')`;
        console.warn(`[ForgeHub] ${msg}`);
        backendStatus(msg);
        return;
      }
    }
    backendStatus("Backend already running");
    return;
  }

  const bin = findBackendBinary();
  if (!bin) {
    backendStatus(`Backend binary not found in: ${process.resourcesPath}`);
    return;
  }

  const userData = app.getPath("userData");
  fs.mkdirSync(userData, { recursive: true });
  const logFd = fs.openSync(path.join(userData, "forgehub-backend.log"), "a");

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    FORGEHUB_HOST: "127.0.0.1",
    FORGEHUB_PORT: "8484",
    FORGEHUB_DEFAULT_DATA_DIR: userData,
    FORGEHUB_WORKFLOW_DIR: path.join(process.resourcesPath, "workflows"),
    FORGEHUB_BUNDLED_WILDCARDS: path.join(process.resourcesPath, "wildcards"),
    FORGEHUB_FRONTEND_DIR: "",
  };
  if (cliDataDir) {
    env.FORGEHUB_CLI_DATA_DIR = cliDataDir;
  }

  backendStatus("Starting backend…");
  backendProc = spawn(bin, cliDataDir ? ["--data-dir", cliDataDir] : [], {
    env,
    stdio: ["ignore", logFd, logFd],
    windowsHide: true,
  });
  backendProc.on("exit", (code) => {
    backendProc = null;
    backendStatus(`Backend exited (code ${code})`);
  });

  // Onefile binaries unpack to a temp dir first — allow up to 60s.
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (!backendProc) {
      backendStatus("Backend failed to start — see forgehub-backend.log");
      return;
    }
    if (await pingBackend()) {
      backendStatus("Backend ready");
      return;
    }
    if (i % 10 === 9) backendStatus("Still starting…");
  }
  backendStatus("Backend is taking too long — see forgehub-backend.log");
}

function createWindow() {
  const iconPath = findIcon();
  const icon = iconPath ? nativeImage.createFromPath(iconPath) : undefined;
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    icon,
    // NOTE: hiddenInset on macOS 26 makes the whole window swallow left-clicks
    // (movableByWindowBackground bug). Default chrome until upstream fix.
    // titleBarStyle: "hiddenInset",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.on("closed", () => {
    win = null;
  });

  if (isDev) {
    win.loadURL("http://localhost:5173");
    win.webContents.openDevTools();
    return;
  }

  // Production: splash with progress while the bundled backend boots,
  // then swap in the real UI.
  win.loadFile(path.join(__dirname, "..", "..", "splash.html"));
  startBackend().finally(() => {
    win?.loadFile(path.join(__dirname, "..", "..", "dist", "index.html"));
  });
}

async function checkForUpdates() {
  const current = app.getVersion();
  try {
    const res = await fetch("https://api.github.com/repos/marcoscmonteiro/ForgeHub/releases/latest", {
      headers: {
        "User-Agent": "ForgeHub",
        Accept: "application/vnd.github+json",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) {
      return { upToDate: true, noReleases: true, current };
    }
    if (!res.ok) return { error: `HTTP ${res.status}`, current };
    const rel = await res.json();
    const latest = String(rel.tag_name ?? "").replace(/^v/, "");
    const newer = (() => {
      const a = latest.split("-")[0].split(".").map(Number);
      const b = current.split("-")[0].split(".").map(Number);
      for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
      return false;
    })();
    if (!latest || !newer) return { upToDate: true, current, latest };
    const pick = (re: RegExp) =>
      (rel.assets ?? []).find((a: { name: string }) => re.test(a.name))?.browser_download_url;
    const downloadUrl =
      process.platform === "darwin" ? pick(/\.dmg$/)
      : process.platform === "win32" ? pick(/\.exe$/)
      : pick(/\.AppImage$/) ?? pick(/\.deb$/);
    return {
      upToDate: false,
      current,
      latest,
      releaseUrl: rel.html_url,
      downloadUrl,
      notes: String(rel.body ?? "").slice(0, 600),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e), current };
  }
}

ipcMain.handle("update:check", checkForUpdates);
ipcMain.on("update:open", (_e, url) => {
  if (typeof url === "string" && url.startsWith("https://")) shell.openExternal(url);
});
ipcMain.handle("dialog:select-directory", async (_e, defaultPath?: string) => {
  const opts: Electron.OpenDialogOptions = {
    properties: ["openDirectory", "createDirectory"],
    ...(typeof defaultPath === "string" && defaultPath && fs.existsSync(defaultPath)
      ? { defaultPath }
      : {}),
  };
  const res = win
    ? await dialog.showOpenDialog(win, opts)
    : await dialog.showOpenDialog(opts);
  return res.canceled || !res.filePaths.length
    ? { canceled: true }
    : { canceled: false, path: res.filePaths[0] };
});
ipcMain.handle("shell:reveal-file", (_e, filePath: string) => {
  if (typeof filePath === "string" && filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
    return true;
  }
  return false;
});
ipcMain.handle("shell:open-path", async (_e, dirPath: string) => {
  if (typeof dirPath === "string" && dirPath && fs.existsSync(dirPath)) {
    const err = await shell.openPath(dirPath);
    return !err;
  }
  return false;
});

app.whenReady().then(createWindow);

app.on("will-quit", () => {
  stopBackend();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
