import { ChevronDown, ChevronUp, Download, History, Loader2, Square, X } from "lucide-react";
import { useState } from "react";
import type { JobRecord } from "../api";
import { useT } from "../i18n";

export function formatBytes(bytes?: number | null): string {
  if (bytes == null || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let val = bytes / 1024;
  let u = 0;
  while (val >= 1024 && u < units.length - 1) {
    val /= 1024;
    u++;
  }
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[u]}`;
}

export function formatDurationMs(ms?: number | null): string {
  if (ms == null || ms < 0) return "—";
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 1) return `${ms}ms`;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

interface Props {
  jobs: JobRecord[];
  now: number;
  cancellingIds: Set<string>;
  onCancelJob: (jobId: string) => void;
  onCancelAll: () => void;
  onOpenHistory: () => void;
}

export default function ActiveJobsBar({
  jobs,
  now,
  cancellingIds,
  onCancelJob,
  onCancelAll,
  onOpenHistory,
}: Props) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);

  if (jobs.length === 0) return null;

  const totalCost = jobs.reduce((acc, j) => acc + (j.cost_usd ?? 0), 0);
  const downloadingCount = jobs.filter((j) => j.status === "downloading").length;
  const generatingCount = jobs.filter((j) => j.status === "in_progress").length;

  const summaryStatus =
    downloadingCount > 0
      ? `${downloadingCount} ${t.jobsDownloading}`
      : generatingCount > 0
      ? `${generatingCount} ${t.jobsGenerating}`
      : t.jobsQueued;

  return (
    <div className="border-b border-border bg-panel/80 px-6 py-2 backdrop-blur-md">
      <div className="flex items-center justify-between gap-3 text-[11px] text-muted">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-2 text-left transition-colors hover:text-text"
        >
          <span
            className="h-2 w-2 rounded-full bg-accent"
            style={{ animation: "fh-pulse 1.6s ease-in-out infinite" }}
          />
          <span className="font-semibold text-text">
            {jobs.length} job{jobs.length > 1 ? "s" : ""}
          </span>
          <span>— {summaryStatus}</span>
          {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
        </button>

        <div className="flex items-center gap-2">
          {totalCost > 0 && (
            <span className="tabular-nums text-[11px] text-muted">
              ~${totalCost.toFixed(3)}
            </span>
          )}
          <button
            type="button"
            onClick={onOpenHistory}
            title={t.jobsHistory}
            className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[10px] font-medium text-muted transition-colors hover:border-border-strong hover:text-text"
          >
            <History size={10} />
            {t.jobsHistory}
          </button>
          {jobs.length > 1 && (
            <button
              type="button"
              onClick={onCancelAll}
              title={t.jobsCancelAll}
              className="flex items-center gap-1 rounded-md border border-danger/40 bg-danger/10 px-2 py-1 text-[10px] font-semibold text-danger transition-colors hover:bg-danger/20"
            >
              <Square size={9} />
              {t.jobsCancelAll}
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
          {jobs.map((job) => {
            const startedMs = (job.started_at ?? job.created_at) * 1000;
            const elapsedMs = Math.max(0, now - startedMs);
            const isDownloading = job.status === "downloading";
            const isGenerating = job.status === "in_progress";
            const cancelling = cancellingIds.has(job.job_id);
            const pct =
              isDownloading && job.bytes_total && job.bytes_total > 0
                ? Math.min(100, Math.round((job.bytes_downloaded / job.bytes_total) * 100))
                : null;
            const promptSnippet = String((job.parameters?.prompt as string) || "").trim();

            return (
              <div
                key={job.job_id}
                className="rounded-lg border border-border/80 bg-bg-elev/70 px-3 py-1.5"
              >
                <div className="flex items-center gap-2 text-[11px]">
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                      isDownloading
                        ? "bg-emerald-500/15 text-emerald-300"
                        : isGenerating
                        ? "bg-accent/20 text-accent-hover"
                        : "bg-panel text-muted"
                    }`}
                  >
                    {isDownloading ? (
                      <Download size={9} className="animate-bounce" />
                    ) : (
                      <Loader2 size={9} className="animate-spin" />
                    )}
                    {isDownloading
                      ? t.jobsDownloading
                      : isGenerating
                      ? t.jobsGenerating
                      : t.jobsQueued}
                  </span>

                  <span className="shrink-0 font-semibold text-text">
                    {job.workflow_name || job.workflow_id}
                  </span>

                  {promptSnippet && (
                    <span className="min-w-0 flex-1 truncate text-[10px] text-faint" title={promptSnippet}>
                      {promptSnippet}
                    </span>
                  )}
                  {!promptSnippet && <span className="flex-1" />}

                  {isDownloading && (
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-emerald-300/90">
                      {job.bytes_total && job.bytes_total > 0
                        ? `${formatBytes(job.bytes_downloaded)} / ${formatBytes(job.bytes_total)} (${pct}%)`
                        : job.bytes_downloaded > 0
                        ? formatBytes(job.bytes_downloaded)
                        : job.files_total > 0
                        ? `${job.files_done}/${job.files_total}`
                        : ""}
                    </span>
                  )}

                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted">
                    {formatDurationMs(elapsedMs)}
                    {job.cost_usd != null && job.cost_usd > 0 ? ` · ~$${job.cost_usd.toFixed(3)}` : ""}
                  </span>

                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => onCancelJob(job.job_id)}
                    title={`${t.cancel} (${job.workflow_name || job.workflow_id})`}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-danger/35 bg-danger/10 px-1.5 py-0.5 text-[10px] font-semibold text-danger transition-colors hover:bg-danger/20 disabled:opacity-40"
                  >
                    <X size={10} />
                    {cancelling ? "…" : t.cancel}
                  </button>
                </div>

                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-bg">
                  {pct !== null ? (
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-accent transition-[width] duration-200"
                      style={{ width: `${pct}%` }}
                    />
                  ) : (
                    <div className="relative h-full w-full">
                      <div
                        className={`absolute h-full w-1/3 rounded-full ${
                          isDownloading
                            ? "bg-gradient-to-r from-emerald-400 to-accent"
                            : "bg-gradient-to-r from-accent to-magenta"
                        }`}
                        style={{ animation: "fh-shimmer 1.8s ease-in-out infinite" }}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
