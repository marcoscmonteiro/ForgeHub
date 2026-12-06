import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { ForgeHubClient, JobOutput, JobRecord, OutputFile, Workflow } from "../api";
import { useT } from "../i18n";
import { formatBytes, formatDurationMs } from "./ActiveJobsBar";
import OutputThumb from "./OutputThumb";

interface Props {
  client: ForgeHubClient;
  open: boolean;
  onClose: () => void;
  workflows: Workflow[];
  mediaHidden?: boolean;
  onToggleMediaHidden?: () => void;
  onImportJob: (job: JobRecord) => void;
  onPreviewOutput: (output: OutputFile, jobOutputs: OutputFile[], job: JobRecord) => void;
  onCancelJob: (jobId: string) => Promise<void>;
  refreshToken: number;
  lightboxOpen?: boolean;
  externalQuery?: { q: string; seq: number } | null;
}

const STATUS_TABS = ["all", "active", "success", "error", "cancelled"] as const;

function formatDate(ts: number): string {
  try {
    return new Date(ts * 1000).toLocaleString(undefined, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function JobsHistoryDrawer({
  client,
  open,
  onClose,
  workflows,
  mediaHidden = false,
  onToggleMediaHidden,
  onImportJob,
  onPreviewOutput,
  onCancelJob,
  refreshToken,
  lightboxOpen = false,
  externalQuery = null,
}: Props) {
  const t = useT();
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>("all");
  const [workflowFilter, setWorkflowFilter] = useState("");
  const [query, setQuery] = useState("");
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await client.listJobs({
        status: statusFilter === "all" ? undefined : statusFilter,
        workflow_id: workflowFilter || undefined,
        q: query.trim() || undefined,
        limit: 80,
      });
      setJobs(res.jobs);
      setTotal(res.total);
    } catch {
      /* ignore transient fetch failures */
    } finally {
      setLoading(false);
    }
  }, [client, statusFilter, workflowFilter, query]);

  useEffect(() => {
    if (!open) return;
    const handle = window.setTimeout(() => {
      void load();
    }, query ? 200 : 0);
    return () => window.clearTimeout(handle);
  }, [open, load, refreshToken, query]);

  useEffect(() => {
    if (!externalQuery) return;
    setStatusFilter("all");
    setWorkflowFilter("");
    setQuery(externalQuery.q);
  }, [externalQuery]);

  useEffect(() => {
    if (!open || lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, lightboxOpen, onClose]);

  if (!open) return null;

  const tabLabel = (tab: (typeof STATUS_TABS)[number]) => {
    switch (tab) {
      case "all":
        return t.jobsAll;
      case "active":
        return t.jobsActive;
      case "success":
        return t.jobsSuccess;
      case "error":
        return t.jobsError;
      case "cancelled":
        return t.jobsCancelled;
    }
  };

  const renderStatusBadge = (job: JobRecord) => {
    switch (job.status) {
      case "success":
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <CheckCircle2 size={11} />
            {t.jobsSuccess}
          </span>
        );
      case "error":
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-danger/15 px-2 py-0.5 text-[10px] font-semibold text-danger">
            <AlertCircle size={11} />
            {t.jobsError}
          </span>
        );
      case "cancelled":
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
            <XCircle size={11} />
            {t.jobsCancelled}
          </span>
        );
      case "downloading":
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <Download size={11} className="animate-bounce" />
            {t.jobsDownloading}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-md bg-accent/20 px-2 py-0.5 text-[10px] font-semibold text-accent-hover">
            <Loader2 size={11} className="animate-spin" />
            {job.status === "in_progress" ? t.jobsGenerating : t.jobsQueued}
          </span>
        );
    }
  };

  const handleDelete = async (job: JobRecord) => {
    setBusyId(job.job_id);
    try {
      await client.deleteJob(job.job_id, false);
      setJobs((prev) => prev.filter((j) => j.job_id !== job.job_id));
      setTotal((n) => Math.max(0, n - 1));
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (job: JobRecord) => {
    setBusyId(job.job_id);
    try {
      await onCancelJob(job.job_id);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const openThumb = (out: JobOutput, allJobOutputs: JobOutput[], job: JobRecord) => {
    if (out.exists === false) return;
    const valid = allJobOutputs.filter((o) => o.exists !== false);
    onPreviewOutput(out, valid.length ? valid : [out], job);
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-3xl flex-col border-l border-border bg-bg shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border bg-panel/80 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <History size={16} className="text-accent" />
            <h2 className="text-[14px] font-bold tracking-tight text-text">{t.jobsHistory}</h2>
            <span className="rounded-md border border-border bg-bg-elev px-2 py-0.5 font-mono text-[10px] text-muted">
              {total}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {onToggleMediaHidden && (
              <button
                type="button"
                onClick={onToggleMediaHidden}
                title={mediaHidden ? t.showOutputs : t.hideOutputs}
                className={`rounded-lg border p-1.5 transition-colors ${
                  mediaHidden
                    ? "border-accent/60 bg-accent/10 text-accent"
                    : "border-border text-muted hover:text-text"
                }`}
              >
                {mediaHidden ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            )}
            <button
              type="button"
              onClick={() => void load()}
              title="Refresh"
              className="rounded-lg border border-border p-1.5 text-muted transition-colors hover:border-border-strong hover:text-text"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border p-1.5 text-muted transition-colors hover:border-border-strong hover:text-text"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="space-y-2.5 border-b border-border bg-panel/40 px-5 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  statusFilter === tab
                    ? "border-accent/60 bg-accent/15 text-accent-hover"
                    : "border-border bg-bg-elev text-muted hover:border-border-strong hover:text-text"
                }`}
              >
                {tabLabel(tab)}
              </button>
            ))}

            <select
              value={workflowFilter}
              onChange={(e) => setWorkflowFilter(e.target.value)}
              className="ml-auto rounded-md border border-border bg-bg-elev px-2.5 py-1 text-[11px] text-text outline-none focus:border-accent"
            >
              <option value="">{t.jobsAll} ({workflows.length})</option>
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.jobsSearch}
              className="w-full rounded-lg border border-border bg-bg-elev py-1.5 pl-8 pr-3 text-[12px] text-text placeholder:text-faint outline-none focus:border-accent"
            />
          </div>
        </div>

        {/* Job List */}
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {loading && jobs.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-muted">
              <Loader2 size={15} className="animate-spin" />
              {t.historyLoading}
            </div>
          ) : jobs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-16 text-center text-[12px] text-faint">
              {t.jobsEmpty}
            </div>
          ) : (
            jobs.map((job) => {
              const isActive =
                job.status === "queued" || job.status === "in_progress" || job.status === "downloading";
              const rawPrompt = String((job.parameters?.prompt as string) || "").trim();
              const expandedPrompt = String((job.parameters_expanded?.prompt as string) || "").trim();
              const paramEntries = Object.entries(job.parameters || {}).filter(
                ([k, v]) => k !== "prompt" && v !== undefined && v !== null && v !== ""
              );
              const runtimeMs =
                job.elapsed_ms ??
                (job.finished_at && job.started_at
                  ? Math.round((job.finished_at - job.started_at) * 1000)
                  : null);
              const dlBytes =
                job.total_download_bytes > 0
                  ? job.total_download_bytes
                  : job.bytes_downloaded > 0
                  ? job.bytes_downloaded
                  : null;

              return (
                <div
                  key={job.job_id}
                  className="rounded-xl border border-border bg-panel/80 p-3.5 shadow-[var(--shadow-panel)] transition-colors hover:border-border-strong"
                >
                  {/* Top row */}
                  <div className="flex flex-wrap items-center gap-2">
                    {renderStatusBadge(job)}
                    <span className="text-[12px] font-semibold text-text">
                      {job.workflow_name || job.workflow_id}
                    </span>
                    {job.batch_index != null && job.batch_total != null && (
                      <span className="rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-accent-hover">
                        #{job.batch_index}/{job.batch_total}
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-faint">
                      {formatDate(job.created_at)}
                    </span>

                    <div className="ml-auto flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onImportJob(job)}
                        title={t.importToForm}
                        className="inline-flex items-center gap-1 rounded-md border border-accent/50 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent-hover transition-colors hover:bg-accent/20"
                      >
                        <RotateCcw size={11} />
                        {t.importToForm}
                      </button>

                      {isActive ? (
                        <button
                          type="button"
                          disabled={busyId === job.job_id}
                          onClick={() => void handleCancel(job)}
                          className="inline-flex items-center gap-1 rounded-md border border-danger/40 bg-danger/10 px-2 py-1 text-[10px] font-semibold text-danger transition-colors hover:bg-danger/20 disabled:opacity-40"
                        >
                          <X size={11} />
                          {t.cancel}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === job.job_id}
                          onClick={() => void handleDelete(job)}
                          title={t.delete}
                          className="rounded-md border border-border p-1 text-muted transition-colors hover:border-danger/50 hover:text-danger disabled:opacity-40"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Metrics strip */}
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] text-muted">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums" title={t.execTime}>
                      <Clock size={10} className="text-faint" />
                      {t.execTime}: <strong className="text-text">{formatDurationMs(runtimeMs)}</strong>
                      {job.download_ms != null && job.download_ms > 0 && (
                        <span className="text-faint"> (dl {formatDurationMs(job.download_ms)})</span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums" title={t.downloadSize}>
                      <HardDrive size={10} className="text-faint" />
                      {t.downloadSize}: <strong className="text-text">{formatBytes(dlBytes)}</strong>
                    </span>
                    {job.cost_usd != null && job.cost_usd > 0 && (
                      <span className="font-mono tabular-nums text-muted">
                        ~${job.cost_usd.toFixed(4)}
                      </span>
                    )}
                    <span className="ml-auto font-mono text-[9px] text-faint" title={job.job_id}>
                      {job.job_id.length > 22 ? `${job.job_id.slice(0, 22)}…` : job.job_id}
                    </span>
                  </div>

                  {/* Error banner */}
                  {job.error && (
                    <div className="mt-2 rounded-lg border border-danger/35 bg-danger/10 px-3 py-2 font-mono text-[11px] leading-snug text-danger break-words">
                      {job.error}
                    </div>
                  )}

                  {/* Prompt */}
                  {(rawPrompt || expandedPrompt) && (
                    <div className="mt-2.5 rounded-lg border border-border/60 bg-bg-elev/60 px-3 py-2">
                      <div className="line-clamp-3 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-text">
                        {rawPrompt || expandedPrompt}
                      </div>
                      {expandedPrompt && expandedPrompt !== rawPrompt && (
                        <div className="mt-1 line-clamp-2 text-[10px] text-faint" title={expandedPrompt}>
                          {expandedPrompt}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Outputs thumbnails */}
                  {job.outputs.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {job.outputs.map((out) => {
                        const missing = out.exists === false;
                        return (
                          <div
                            key={`${job.job_id}-${out.subfolder}/${out.filename}`}
                            className="group relative flex flex-col overflow-hidden rounded-lg border border-border bg-bg"
                          >
                            <button
                              type="button"
                              disabled={missing || mediaHidden}
                              onClick={() => openThumb(out, job.outputs, job)}
                              title={missing ? t.fileRemoved : out.filename}
                              className={`relative h-24 w-24 overflow-hidden bg-bg ${
                                missing || mediaHidden
                                  ? "cursor-default opacity-60"
                                  : "cursor-pointer transition-transform hover:scale-[1.02]"
                              }`}
                            >
                              {mediaHidden ? (
                                <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-[9px] text-faint">
                                  <EyeOff size={14} />
                                  <span>{t.outputsHiddenNotice}</span>
                                </div>
                              ) : missing ? (
                                <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-[9px] text-faint">
                                  <AlertCircle size={14} />
                                  <span>{t.fileRemoved}</span>
                                </div>
                              ) : (
                                <OutputThumb output={out} showPlayOverlay />
                              )}
                            </button>
                            <div className="flex items-center justify-between gap-1 border-t border-border/60 bg-panel/70 px-1.5 py-0.5 font-mono text-[9px] text-muted">
                              <span className="truncate">{formatBytes(out.size)}</span>
                              {!missing && (
                                <a
                                  href={out.url}
                                  download={out.filename}
                                  onClick={(e) => e.stopPropagation()}
                                  title={t.download}
                                  className="text-muted hover:text-accent"
                                >
                                  <Download size={10} />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Expandable call parameters & traces */}
                  {(paramEntries.length > 0 ||
                    Object.keys(job.inputs || {}).length > 0 ||
                    Object.keys(job.texts || {}).length > 0) && (
                    <details className="group mt-2.5 rounded-lg border border-border/60 bg-bg-elev/40">
                      <summary className="flex cursor-pointer select-none items-center gap-1.5 px-2.5 py-1.5 text-[10px] font-medium text-muted hover:text-text">
                        <ChevronRight size={11} className="transition-transform group-open:rotate-90" />
                        {t.parametersLabel} ({paramEntries.length})
                      </summary>
                      <div className="space-y-2 border-t border-border/60 px-2.5 py-2 text-[10px]">
                        {paramEntries.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {paramEntries.map(([k, v]) => (
                              <span
                                key={k}
                                className="rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-[10px] text-muted"
                              >
                                <span className="text-faint">{k}:</span>{" "}
                                <span className="text-text">{String(v)}</span>
                              </span>
                            ))}
                          </div>
                        )}
                        {job.inputs && Object.keys(job.inputs).length > 0 && (
                          <div className="font-mono text-[10px] text-faint">
                            inputs: {JSON.stringify(job.inputs)}
                          </div>
                        )}
                        {job.texts &&
                          Object.entries(job.texts).map(([label, text]) => (
                            <div key={label} className="rounded border border-border/60 bg-bg p-2">
                              <div className="mb-0.5 font-semibold text-muted">{label}</div>
                              <pre className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[10px] text-text/85">
                                {text}
                              </pre>
                            </div>
                          ))}
                      </div>
                    </details>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
