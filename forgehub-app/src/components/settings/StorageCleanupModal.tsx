import { AlertTriangle, Trash2, X } from "lucide-react";
import type { StorageCleanupSummary } from "../../api";
import { format, useT } from "../../i18n";
import { formatBytes } from "../ActiveJobsBar";
import { Button, Label, TextInput } from "../ui";

interface Props {
  open: boolean;
  loading: boolean;
  running: boolean;
  summary: StorageCleanupSummary | null;
  keepSettings: boolean;
  onKeepSettingsChange: (keep: boolean) => void;
  preserveFavorites: boolean;
  onPreserveFavoritesChange: (preserve: boolean) => void;
  confirmText: string;
  onConfirmTextChange: (text: string) => void;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}

export default function StorageCleanupModal({
  open,
  loading,
  running,
  summary,
  keepSettings,
  onKeepSettingsChange,
  preserveFavorites,
  onPreserveFavoritesChange,
  confirmText,
  onConfirmTextChange,
  error,
  onClose,
  onConfirm,
}: Props) {
  const t = useT();
  if (!open) return null;

  const fmtSize = (b: number) => (b <= 0 ? "0 B" : formatBytes(b));

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={(e) => {
        e.stopPropagation();
        if (!running) onClose();
      }}
    >
      <div
        className="max-h-[90vh] w-[460px] overflow-y-auto rounded-2xl border border-danger/40 bg-panel p-5 shadow-[var(--shadow-pop)]"
        style={{ animation: "fh-fade-up .15s ease-out" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-bold text-danger">
            <Trash2 size={15} />
            {t.storageCleanupTitle}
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

        <div className="mb-3 flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2.5 text-[12px] leading-relaxed text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>{t.storageCleanupWarning}</span>
        </div>

        {loading && (
          <div className="py-6 text-center text-[12px] text-muted">
            {t.storageCleanupLoading}
          </div>
        )}

        {summary && (
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-faint">
                {t.storageCleanupBaseDir}
              </div>
              <div className="select-all break-all rounded-md border border-border bg-bg-elev px-2.5 py-1.5 font-mono text-[11px] text-text">
                {summary.data_dir}
              </div>
            </div>

            {(() => {
              const cats = summary.categories;
              const favInfo = summary.favorites;
              const hasFavs = (favInfo?.items ?? 0) > 0;
              const pfActive = hasFavs && preserveFavorites;
              const outFilesToDelete = pfActive
                ? Math.max(0, cats.outputs.files - (favInfo?.files ?? 0))
                : cats.outputs.files;
              const outBytesToDelete = pfActive
                ? Math.max(0, cats.outputs.bytes - (favInfo?.bytes ?? 0))
                : cats.outputs.bytes;
              const totals = pfActive
                ? keepSettings
                  ? summary.totals_preserve_favorites_keep_settings ?? summary.totals_keep_settings
                  : summary.totals_preserve_favorites_reset_all ?? summary.totals_reset_all
                : keepSettings
                  ? summary.totals_keep_settings
                  : summary.totals_reset_all;
              const rows = [
                { label: t.storageCleanupOutputs, files: outFilesToDelete, bytes: outBytesToDelete },
                { label: t.storageCleanupUploads, files: cats.uploads.files, bytes: cats.uploads.bytes },
                { label: t.storageCleanupThumbs, files: cats.thumbs.files, bytes: cats.thumbs.bytes },
                {
                  label: pfActive
                    ? t.storageCleanupDatabase
                    : `${t.storageCleanupDatabase} (${format(t.storageCleanupDatabaseDetail, cats.database.jobs, cats.database.batches)})`,
                  files: pfActive ? 0 : cats.database.files,
                  bytes: pfActive ? 0 : cats.database.bytes,
                },
              ];
              if (!keepSettings && cats.settings.exists) {
                rows.push({
                  label: t.storageCleanupSettings,
                  files: cats.settings.files,
                  bytes: cats.settings.bytes,
                });
              }
              return (
                <div className="rounded-lg border border-border bg-bg-elev/70 p-3 text-[11px]">
                  <div className="space-y-1.5">
                    {rows.map((r) => (
                      <div key={r.label} className="flex items-center justify-between gap-2 text-muted">
                        <span className="min-w-0 truncate">{r.label}</span>
                        <span className="shrink-0 font-mono tabular-nums text-text">
                          {format(t.storageCleanupFilesCount, r.files)} · {fmtSize(r.bytes)}
                        </span>
                      </div>
                    ))}
                    {hasFavs && favInfo && (
                      <div className="flex items-center justify-between gap-2 rounded border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-amber-200">
                        <span className="min-w-0 truncate">
                          {format(t.storageCleanupFavoritesBadge, favInfo.items, fmtSize(favInfo.bytes))}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums">
                          {format(t.storageCleanupFilesCount, favInfo.files)}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2 font-semibold text-text">
                    <span>{t.storageCleanupTotal}</span>
                    <span className="font-mono tabular-nums text-danger">
                      {format(t.storageCleanupFilesCount, totals.files)} · {fmtSize(totals.bytes)}
                    </span>
                  </div>
                </div>
              );
            })()}

            <div className="text-[10px] text-faint">
              {t.storageCleanupPreservedHint}
            </div>

            {(summary.favorites?.items ?? 0) > 0 && summary.favorites && (
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={preserveFavorites}
                  onChange={(e) => onPreserveFavoritesChange(e.target.checked)}
                  disabled={running}
                  className="mt-0.5 accent-[var(--color-accent)]"
                />
                <span>
                  <span className="block font-medium text-amber-200">
                    {format(
                      t.storageCleanupPreserveFavorites,
                      summary.favorites.items,
                      fmtSize(summary.favorites.bytes)
                    )}
                  </span>
                  <span className="block text-[10px] text-amber-200/75">
                    {t.storageCleanupPreserveFavoritesHint}
                  </span>
                </span>
              </label>
            )}

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-bg-elev/40 px-2.5 py-2 text-[11px]">
              <input
                type="checkbox"
                checked={keepSettings}
                onChange={(e) => onKeepSettingsChange(e.target.checked)}
                disabled={running}
                className="mt-0.5 accent-[var(--color-accent)]"
              />
              <span>
                <span className="block font-medium text-text">{t.storageCleanupKeepSettings}</span>
                <span className="block text-[10px] text-faint">{t.storageCleanupKeepSettingsHint}</span>
              </span>
            </label>

            {summary.has_active_work && (
              <div className="rounded-md border border-danger/40 bg-danger/10 px-2.5 py-2 text-[11px] text-danger">
                {t.storageCleanupActiveBlocked}
              </div>
            )}

            <div>
              <Label>{t.storageCleanupConfirmLabel}</Label>
              <TextInput
                value={confirmText}
                onChange={(e) => onConfirmTextChange(e.target.value)}
                placeholder={t.storageCleanupConfirmPlaceholder}
                disabled={running || summary.has_active_work}
                className="font-mono text-[13px]"
                autoFocus
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-md bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">
            {error}
          </div>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={running}
            onClick={onClose}
          >
            {t.cancel}
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={
              running ||
              loading ||
              !summary ||
              summary.has_active_work ||
              confirmText.trim() !== "YES"
            }
            onClick={onConfirm}
          >
            {running ? t.storageCleanupRunning : t.storageCleanupConfirmButton}
          </Button>
        </div>
      </div>
    </div>
  );
}
