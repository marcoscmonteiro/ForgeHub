import clsx from "clsx";
import { Check, FolderOpen, FolderUp, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type {
  ForgeHubClient,
  LibraryCollectionFacet,
  LibraryExportResponse,
  OutputFile,
} from "../api";
import { format, useT } from "../i18n";
import { formatBytes } from "./ActiveJobsBar";

const LAST_EXPORT_DIR_KEY = "forgehub.lastExportDir";

interface Props {
  open: boolean;
  client: ForgeHubClient;
  initialScope: "items" | "favorites" | "collection";
  selectedItems: OutputFile[];
  favoritesCount: number;
  collections: LibraryCollectionFacet[];
  initialCollectionId?: string;
  onClose: () => void;
}

export default function ExportMediaModal({
  open,
  client,
  initialScope,
  selectedItems,
  favoritesCount,
  collections,
  initialCollectionId,
  onClose,
}: Props) {
  const t = useT();
  const bridge = (window as { forgehub?: { selectDirectory?: (p?: string) => Promise<{ canceled: boolean; path?: string }>; openPath?: (p: string) => Promise<boolean> } }).forgehub;

  const [scope, setScope] = useState<"items" | "favorites" | "collection">(initialScope);
  const [collectionId, setCollectionId] = useState(initialCollectionId || "");
  const [destDir, setDestDir] = useState(() => {
    try {
      return localStorage.getItem(LAST_EXPORT_DIR_KEY) || "";
    } catch {
      return "";
    }
  });
  const [includeMeta, setIncludeMeta] = useState(false);
  const [conflict, setConflict] = useState<"skip" | "rename">("skip");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<LibraryExportResponse | null>(null);

  useEffect(() => {
    if (!open) return;
    setScope(initialScope);
    setCollectionId(initialCollectionId || collections[0]?.collection_id || "");
    setError("");
    setResult(null);
  }, [open, initialScope, initialCollectionId, collections]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !running) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, running, onClose]);

  if (!open) return null;

  async function pickFolder() {
    if (!bridge?.selectDirectory) return;
    const res = await bridge.selectDirectory(destDir || undefined);
    if (!res.canceled && res.path) {
      setDestDir(res.path);
      try {
        localStorage.setItem(LAST_EXPORT_DIR_KEY, res.path);
      } catch {
        /* ignore */
      }
    }
  }

  async function runExport() {
    const dest = destDir.trim();
    if (!dest || running) return;
    setRunning(true);
    setError("");
    setResult(null);
    try {
      try {
        localStorage.setItem(LAST_EXPORT_DIR_KEY, dest);
      } catch {
        /* ignore */
      }
      const res = await client.exportLibraryMedia({
        destination_dir: dest,
        scope,
        items:
          scope === "items"
            ? selectedItems.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" }))
            : [],
        collection_id: scope === "collection" ? collectionId : undefined,
        include_meta: includeMeta,
        conflict,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }

  const canSubmit =
    destDir.trim().length > 0 &&
    !running &&
    ((scope === "items" && selectedItems.length > 0) ||
      (scope === "favorites" && favoritesCount > 0) ||
      (scope === "collection" && !!collectionId));

  const skippedNote = result && result.skipped > 0 ? ` · ${result.skipped} skipped` : "";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!running) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ animation: "fh-fade-up .15s ease-out" }}
        className="w-full max-w-md rounded-2xl border border-border-strong bg-panel p-5 shadow-[var(--shadow-pop)]"
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-bold text-text">
            <FolderUp size={16} className="text-accent" />
            <span>{t.exportTitle}</span>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={onClose}
            className="rounded-md p-1 text-muted hover:bg-panel-hover hover:text-text disabled:opacity-40"
          >
            <X size={15} />
          </button>
        </div>

        <div className="space-y-4 text-[12px]">
          {/* Scope selection */}
          <div>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-faint">
              {t.exportScope}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={selectedItems.length === 0 || running}
                onClick={() => setScope("items")}
                className={clsx(
                  "rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors disabled:opacity-35",
                  scope === "items"
                    ? "border-accent/60 bg-accent/18 text-accent-hover"
                    : "border-border bg-bg-elev text-muted hover:text-text"
                )}
              >
                {format(t.exportScopeSelected, selectedItems.length)}
              </button>
              <button
                type="button"
                disabled={favoritesCount === 0 || running}
                onClick={() => setScope("favorites")}
                className={clsx(
                  "rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors disabled:opacity-35",
                  scope === "favorites"
                    ? "border-accent/60 bg-accent/18 text-accent-hover"
                    : "border-border bg-bg-elev text-muted hover:text-text"
                )}
              >
                {format(t.exportScopeFavorites, favoritesCount)}
              </button>
              <button
                type="button"
                disabled={collections.length === 0 || running}
                onClick={() => setScope("collection")}
                className={clsx(
                  "rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors disabled:opacity-35",
                  scope === "collection"
                    ? "border-accent/60 bg-accent/18 text-accent-hover"
                    : "border-border bg-bg-elev text-muted hover:text-text"
                )}
              >
                {t.exportScopeCollection}
              </button>
            </div>

            {scope === "collection" && collections.length > 0 && (
              <select
                value={collectionId}
                disabled={running}
                onChange={(e) => setCollectionId(e.target.value)}
                className="mt-2 w-full rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[12px] text-text outline-none focus:border-accent/60"
              >
                {collections.map((c) => (
                  <option key={c.collection_id} value={c.collection_id}>
                    {c.name} ({c.count})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Destination Folder */}
          <div>
            <label className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.08em] text-faint">
              {t.exportDestLabel}
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={destDir}
                disabled={running}
                onChange={(e) => setDestDir(e.target.value)}
                placeholder={t.exportDestPlaceholder}
                className="min-w-0 flex-1 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 font-mono text-[11px] text-text outline-none placeholder:text-faint focus:border-accent/60"
              />
              {bridge?.selectDirectory && (
                <button
                  type="button"
                  disabled={running}
                  onClick={() => void pickFolder()}
                  className="shrink-0 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] font-medium text-text transition-colors hover:border-accent/50 hover:text-accent-hover disabled:opacity-40"
                >
                  {t.exportBrowse}
                </button>
              )}
            </div>
          </div>

          {/* Options */}
          <div className="space-y-2.5 rounded-xl border border-border bg-bg-elev/60 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-text">
              <input
                type="checkbox"
                checked={includeMeta}
                disabled={running}
                onChange={(e) => setIncludeMeta(e.target.checked)}
                className="accent-[var(--color-accent)]"
              />
              <span>{t.exportIncludeMeta}</span>
            </label>

            <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
              <span className="text-[11px] text-muted">{t.exportConflictLabel}</span>
              <div className="inline-flex rounded-md border border-border bg-panel p-0.5 text-[10px]">
                <button
                  type="button"
                  disabled={running}
                  onClick={() => setConflict("skip")}
                  className={clsx(
                    "rounded px-2 py-0.5 font-medium transition-colors",
                    conflict === "skip"
                      ? "bg-accent/20 text-accent-hover"
                      : "text-muted hover:text-text"
                  )}
                >
                  {t.exportConflictSkip}
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => setConflict("rename")}
                  className={clsx(
                    "rounded px-2 py-0.5 font-medium transition-colors",
                    conflict === "rename"
                      ? "bg-accent/20 text-accent-hover"
                      : "text-muted hover:text-text"
                  )}
                >
                  {t.exportConflictRename}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[11px] text-danger">
              {error}
            </div>
          )}

          {result && (
            <div className="space-y-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-300">
              <div className="flex items-center gap-1.5 font-medium">
                <Check size={13} />
                <span>
                  {format(t.exportDone, result.copied, formatBytes(result.total_bytes), skippedNote)}
                </span>
              </div>
              {result.errors.length > 0 && (
                <div className="text-[10px] text-amber-300">
                  {result.errors.slice(0, 3).join("; ")}
                </div>
              )}
              {bridge?.openPath && (
                <button
                  type="button"
                  onClick={() => void bridge.openPath?.(result.destination_dir)}
                  className="inline-flex items-center gap-1 rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                >
                  <FolderOpen size={11} />
                  <span>{t.exportOpenDest}</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={running}
            onClick={onClose}
            className="rounded-lg border border-border px-3 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-40"
          >
            {t.close}
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void runExport()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent/60 bg-accent/20 px-3.5 py-1.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/30 disabled:opacity-40"
          >
            {running ? <Loader2 size={12} className="animate-spin" /> : <FolderUp size={12} />}
            <span>{running ? t.exportRunning : t.exportStart}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
