# ForgeHub

![ForgeHub](img/banner.jpeg)

[![Release](https://img.shields.io/github/v/release/huchukato/ForgeHub)](https://github.com/huchukato/ForgeHub/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/huchukato/ForgeHub/total)](https://github.com/huchukato/ForgeHub/releases)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-blue)](#-download-desktop-app)
[![Runpod](https://img.shields.io/badge/Runpod-Serverless-6931D8)](https://runpod.io)
[![Stack](https://img.shields.io/badge/stack-FastAPI%20%2B%20React%20%2B%20Electron-009688)](#-frontend)

A desktop/web app for orchestrating ComfyUI workflows on **Runpod Serverless** endpoints and **RunPod Pods** — wildcard prompts, QwenVL prompt enhancer, drag-and-drop media uploads, autonomous job/batch queue, persistent submission history and paginated output gallery. Backend bundled: nothing else to install.

Companion to the workers: [runpod-qwen21](https://github.com/huchukato/runpod-qwen21) (Qwen Image 2.1 T2I/Edit + Pony) · [runpod-minimax-h3](https://github.com/huchukato/runpod-minimax-h3) (MiniMax H3 video+audio) · [runpod-ltx-25](https://github.com/huchukato/runpod-ltx-25) (LTX 2.5 video+audio: I2VA/T2VA, FL2VA, pose loops, Director). Both video workers also ship **RelayVSR x2** — one-step video upscaling for any input clip.

It also ships built-in **RunPod Cloud** workflows — [RunPod Public Endpoints](https://docs.runpod.io/public-endpoints/reference) that run with just your API key, no endpoint to deploy, billed per use:

| Workflow | What it does | Price |
| --- | --- | --- |
| Nano Banana 2 Edit | Multi-image editing (up to 14 refs), up to 4K | $0.0875–0.175/img |
| Z-Image Turbo T2I | Fast 6B text-to-image | $0.005/img |
| Flux Schnell T2I | FLUX draft generation | $0.0024/MP |
| Flux Dev T2I | FLUX flagship quality | $0.02/MP |
| Seedream 4.0 T2I | ByteDance text-to-image | $0.027/img |
| Chatterbox Turbo TTS | Text-to-speech, 20 voices + voice clone | $0.001/s |
| Minimax Speech 02 HD | HD TTS with emotion control | $0.05/1K chars |

Prompt assist (Settings → LLM service) can also run on RunPod LLMs — **Qwen3 32B** and **Moonshot Kimi** — reusing the same API key.

## ✨ Fork enhancements & fixes

Improvements and bug fixes added on top of upstream (`origin/main`):

- **RunPod Pod URL support** — Connect directly to running RunPod Pods (`https://<pod-id>-8000.proxy.runpod.net` or `http://...`) alongside Serverless endpoints, with automatic Pod discovery in **Settings → Detect from account** (`[Pod]` / `[Serverless]` labels).
- **Autonomous background JobManager & safe concurrent downloads** — Job polling and output downloads run autonomously in backend background tasks and are persisted in SQLite (`data/storage/jobs.db`, WAL mode), surviving browser refreshes, tab closures, workflow switches, and backend restarts. Large HTTP and SigV4-signed RunPod S3 outputs stream directly to disk in 256 KB chunks via hidden temp files, use atomic collision-free filenames across parallel workers, deduplicate concurrent polls (single-flight), cap concurrent downloads (`FORGEHUB_MAX_CONCURRENT_DOWNLOADS`), support cooperative mid-stream cancellation, and preserve active jobs when updating settings (`PUT /settings`).
- **Per-job progress bar & unified submission history** — `ActiveJobsBar` shows each running job individually (`queued` / `generating` / `downloading` with byte/% progress, elapsed time, summed cost, and individual cancel). `JobsHistoryDrawer` records all submissions (succeeded, failed, and cancelled) with execution time, download size, error details, call parameters, clickable image/video thumbnails opening in the Lightbox, one-time migration of legacy outputs, and one-click **Import to form** (restoring workflow, raw wildcards, and existing input media). The Prompt card's quick *History* popover is unified on the same store.
- **Repeatable batch execution (`1–500` runs)** — Compact repeat selector next to **Execute** (with clear button, dark-themed steppers, and auto-reset to `1` on reload/model switch) powered by a persistent backend batch runner. Features configurable max concurrency (`Batch concurrency`, default `1`, adjustable `1–10` in Settings), fresh per-iteration wildcard expansion, a 5-consecutive-failure circuit breaker, restart resume, configurable large-batch confirmation threshold (default `20`, `0 = never ask`), and **Stop pending** (halts remaining runs while letting in-flight jobs finish or be cancelled individually).
- **Server-side outputs pagination & dual gallery modes** — Removed the 200-item output cap via `GET /outputs?limit=&offset=&kind=` with server-side media-type filtering (`all` / `image` / `video` / `audio`) and accurate Hero filmstrip `+N` totals. Choose between **Continuous list** *(default, Load more)* and **Paged** (`Prev` / `Page X / Y` / `Next`) modes with configurable page sizes (`40`, `100`, `200`, `500`) in Settings.
- **Per-workflow draft persistence & UI controls** — Switching between models or reloading preserves each workflow's form parameters, uploaded image slots, and prompt traces in `localStorage` (`Reset defaults` restores only the active workflow). Added a persisted **Hide / Show outputs** privacy toggle across the Hero panel, Gallery, Lightbox, and Job History.
- **Windows lifecycle launcher** — Added `forgehub.bat` (`start`, `restart`, `stop`, `status`, `logs`, `--build`, `--fg`, `--open`) for background server management on Windows.
- **Key fixes** — Fixed `QwenImage21-T2I-Wildcards.meta.json` enhancer presets (`"QWEN › Txt2img"` and `"PONY › Natural Language"`) to match `QwenVL_Unified_PromptEnhancer`; fixed video and image thumbnails in both panels with Windows-safe concurrent generation, `0s` seek fallback for short videos, and a shared `OutputThumb` component.

## 📥 Download (desktop app)

Get the latest build from [Releases](https://github.com/huchukato/ForgeHub/releases/latest) — the backend is bundled, nothing else to install:

| Platform | File |
| --- | --- |
| macOS (Apple Silicon) | `ForgeHub-*-arm64.dmg` |
| Windows | `ForgeHub.Setup.*.exe` |
| Linux | `ForgeHub-*.AppImage` · `forgehub-app_*_amd64.deb` |

Unsigned builds — how to open them:

- **macOS**: run `xattr -dr com.apple.quarantine /Applications/ForgeHub.app` (or right-click → Open), or install [Sentinel](https://github.com/alienator88/Sentinel-App) — `brew install --cask sentinel` — and drop the app on "Allow unsigned app to launch".
- **Windows**: click "More info → Run anyway".

Then set your Runpod API key in **Settings** — "Detect from account" lists your endpoints automatically.

## ⚡ Quick start (from source)

**macOS / Linux**

```bash
git clone https://github.com/huchukato/ForgeHub.git && cd ForgeHub
./start.sh
```

**Windows**

```bat
git clone https://github.com/huchukato/ForgeHub.git && cd ForgeHub
start.bat
```

For background service management on Windows, you can also use `forgehub.bat`:

```bat
forgehub.bat restart --build --open   :: stop, rebuild frontend, start in background and open browser
forgehub.bat status                   :: check running PID and URL
forgehub.bat logs                     :: tail backend logs
forgehub.bat stop                     :: stop the background server
```

The script handles everything: installs **uv** if missing, creates `.venv` and installs the backend (`pip install -e .`), runs `npm install` + frontend build, then starts on **http://127.0.0.1:8484**. On first run it copies `.env.example` → `.env`: fill it in (Runpod API key + endpoint id) and relaunch.

Options: `./start.sh --build` forces a frontend rebuild · `./start.sh --dev` starts backend + Vite dev server (:5173, hot reload).

Prerequisites: only **Node.js** (for the frontend build) — everything else is handled by uv.

## ☁️ Execution

Jobs run on a RunPod Serverless endpoint or a compatible RunPod Pod URL: `/run` → autonomous backend `/status` polling → streamed HTTP / SigV4 S3 or base64 output saved atomically to `data/storage/outputs` and served from `/outputs/`. Active jobs, batches, and submission history are persisted in `data/storage/jobs.db`, so refreshes, closing the browser, or restarting the backend do not lose in-flight work. Set your API key + endpoint/Pod URL in Settings (or `.env`) — "Detect from account" lists both Serverless endpoints and running Pods automatically.

Wildcard expansion (`__pmp/…__`, `__mmh3/…__`, `__ltx/…__`) and runtime selects happen backend-side (re-expanded per iteration in repeatable batches) — the `wildcards/` directory is bundled; override with `FORGEHUB_WILDCARD_DIRS` (colon-separated).

The active jobs bar shows per-job phases (`queued`, `generating`, `downloading` with progress), batch progress, elapsed time, summed estimated cost (`~$X.XXX`), and individual cancellation.

## 🔧 Environment variables

- `FORGEHUB_HOST` / `FORGEHUB_PORT` — backend bind (default `0.0.0.0:8484`)
- `RUNPOD_API_KEY` / `RUNPOD_ENDPOINT_ID` — serverless endpoint ID or direct Pod URL (`https://<pod-id>-8000.proxy.runpod.net`)
- `RUNPOD_S3_ACCESS_ID` / `RUNPOD_S3_ACCESS_SECRET` / `RUNPOD_S3_BUCKET` / `RUNPOD_S3_DATACENTER` — optional RunPod network volume S3 offload (downloaded via SigV4) for large outputs
- `FORGEHUB_STORAGE_DIR` — output/upload storage and `jobs.db` location (default `data/storage`)
- `FORGEHUB_WILDCARD_DIRS` — wildcard dirs (default `./wildcards`)
- `FORGEHUB_NO_WORKFLOW_SYNC` — set to `1` to disable automatic upstream workflow sync and use local `workflows/` edits directly
- `FORGEHUB_MAX_CONCURRENT_DOWNLOADS` — max simultaneous output downloads/remuxes (default `3`)
- `FORGEHUB_MAX_OUTPUTS_LIMIT` — max page size accepted by `GET /outputs` (default `500`)
- `FORGEHUB_BATCH_CONCURRENCY` — default max concurrent jobs per batch (`1–10`, default `1`; also editable in Settings)
- `FORGEHUB_CHAT_LLM_URL` / `FORGEHUB_CHAT_LLM_MODEL` / `FORGEHUB_CHAT_LLM_KEY` — optional prompt assist (OpenAI-compatible)
- `FORGEHUB_CHAT_BASE_URL` — optional QwenVL-Mod `/qwenvl/chat` endpoint
- `FORGEHUB_FRONTEND_DIR` — frontend dist served from `/`

See `.env.example` for the full set.

## 🖥️ Frontend

```bash
cd forgehub-app
npm run dev            # Vite dev server
npm run build          # production build (served by the backend)
npm run electron:dev   # Electron desktop in dev
npm run electron:build # dmg/exe via electron-builder
```

The packaged desktop app spawns its own bundled backend on `127.0.0.1:8484` — nothing to configure. In `electron:dev` it loads the Vite dev server, so start the backend too (e.g. `./start.sh`).

## 🧩 Workflows

JSON files in ComfyUI **API format** (`Export API`), with an optional `.meta.json` for metadata/parameters:

```json
{
  "id": "pony-txt2img",
  "name": "Pony XL Txt2Img",
  "category": "image",
  "description": "Generate images with Pony Diffusion XL",
  "tags": ["pony", "sdxl"],
  "parameters": [],
  "outputs": ["image"]
}
```

Categories: free-form — use model names so the sidebar groups sensibly (e.g. `LTX 2.5`, `MiniMax H3`, `Qwen Image 2.1`, `Pony`, `RunPod Cloud`). Groups are collapsible in the sidebar.

### RunPod Public Endpoints

A meta can point at any [RunPod Public Endpoint](https://docs.runpod.io/public-endpoints/reference) — no dedicated endpoint, no ComfyUI graph, per-use billing on your RunPod account:

```json
{
  "id": "nanobanana2-edit",
  "name": "Nano Banana 2 Edit",
  "category": "RunPod Cloud",
  "endpoint_id": "google-nano-banana-2-edit",
  "public_endpoint": true,
  "outputs": ["image"],
  "parameters": [
    { "key": "prompt", "label": "Edit instruction", "type": "text", "target": "job" },
    { "key": "images", "type": "images", "target": "job", "max": 14 },
    { "key": "resolution", "type": "select", "target": "job",
      "default": "1k", "options": ["1k", "2k", "4k"] }
  ]
}
```

- `public_endpoint: true` — the workflow `.json` is just `{}`; every `target: "job"` parameter is sent 1:1 in the job `input`, empty values are dropped, and `images` go base64.
- The job output is normalized from the endpoint's shape (`output.result`, `output.image_url`, `output.audio_url` — URL or base64) and `output.cost` is shown as the real job price.
- Bundled PE workflows: **Nano Banana 2 Edit**, **Z-Image Turbo**, **Flux Schnell**, **Flux Dev**, **Seedream 4.0** (image), **Chatterbox Turbo**, **Minimax Speech 02 HD** (audio).
- Chat/prompt-assist can also run on RunPod LLMs — Settings → Prompt Assist → *RunPod · Qwen3 32B* or *RunPod · Moonshot Kimi* reuses your RunPod API key automatically.
