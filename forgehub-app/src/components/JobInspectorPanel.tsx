import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Film,
  HardDrive,
  History,
  Loader2,
  PanelRightClose,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import type { ForgeHubClient, JobOutput, JobRecord, OutputFile, OutputJobLookup } from "../api";
import { useT } from "../i18n";
import { formatBytes, formatDurationMs } from "./ActiveJobsBar";
import OutputThumb from "./OutputThumb";

interface Props {
  client: ForgeHubClient;
  currentOutput: OutputFile;
  dims: { w: number; h: number } | null;
  lookup: OutputJobLookup | null;
  loading: boolean;
  inputExistence: Record<string, boolean>;
  canUsePrompt?: boolean;
  onClosePanel: () => void;
  onNavigateOutput: (o: OutputFile) => void;
  onImportJob?: (job: JobRecord) => void | Promise<void>;
  onUsePromptOnly?: (prompt: string) => void;
  onCancelJob?: (jobId: string) => Promise<void>;
  onDeleteJob?: (jobId: string) => Promise<void>;
  onOpenInHistory?: (jobId?: string) => void;
  onRestoreEditorProject?: (o: OutputFile) => void | Promise<void>;
}

function keyOf(o: Pick<OutputFile, "subfolder" | "filename">) {
  return `${o.subfolder}/${o.filename}`;
}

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

function inputMediaSrc(client: ForgeHubClient, name: string): string {
  if (name.startsWith("http://") || name.startsWith("https://") || name.startsWith("data:")) {
    return name;
  }
  return client.abs(`/outputs/${encodeURIComponent(name)}?type=input`);
}

export default function JobInspectorPanel({
  client,
  currentOutput,
  dims,
  lookup,
  loading,
  inputExistence,
  canUsePrompt = false,
  onClosePanel,
  onNavigateOutput,
  onImportJob,
  onUsePromptOnly,
  onCancelJob,
  onDeleteJob,
  onOpenInHistory,
  onRestoreEditorProject,
}: Props) {
  const t = useT();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [promptApplied, setPromptApplied] = useState(false);
  const [busyAction, setBusyAction] = useState<"cancel" | "deleteJob" | "restoreProject" | null>(null);

  const copyText = (key: string, text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    }).catch(() => {});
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

  const job = lookup?.job ?? null;
  const source = lookup?.source ?? "none";
  const isVideoEditorJob = job?.workflow_id === "video-editor";
  const hasEditorProject = Boolean(lookup?.has_editor_project);
  const isJobStore = source === "job_store" && job !== null;
  const isActive =
    job !== null &&
    (job.status === "queued" || job.status === "in_progress" || job.status === "downloading");

  const rawPrompt = job ? String((job.parameters?.prompt as string) || "").trim() : "";
  const expandedPrompt = job ? String((job.parameters_expanded?.prompt as string) || "").trim() : "";
  const promptToUse = rawPrompt || expandedPrompt;

  const paramEntries = job
    ? Object.entries(job.parameters || {}).filter(
        ([k, v]) => k !== "prompt" && v !== undefined && v !== null && v !== ""
      )
    : [];

  const inputsObj = job?.inputs || {};
  const rawImages = Array.isArray(inputsObj.images)
    ? inputsObj.images.map((x) => String(x)).filter(Boolean)
    : [];
  const rawVideo = typeof inputsObj.video === "string" && inputsObj.video ? inputsObj.video : "";
  const otherInputEntries = Object.entries(inputsObj).filter(
    ([k, v]) => k !== "images" && k !== "images_key" && k !== "video" && v !== undefined && v !== null && v !== ""
  );
  const hasInputs = rawImages.length > 0 || !!rawVideo || otherInputEntries.length > 0;

  const runtimeMs = job
    ? job.elapsed_ms ??
      (job.finished_at && job.started_at ? Math.round((job.finished_at - job.started_at) * 1000) : null)
    : null;
  const dlBytes = job
    ? job.total_download_bytes > 0
      ? job.total_download_bytes
      : job.bytes_downloaded > 0
      ? job.bytes_downloaded
      : currentOutput.size ?? null
    : currentOutput.size ?? null;

  const textEntries = job ? Object.entries(job.texts || {}) : [];
  const siblingOutputs: JobOutput[] = job?.outputs || [];

  const handleCancel = async () => {
    if (!job || !onCancelJob) return;
    setBusyAction("cancel");
    try {
      await onCancelJob(job.job_id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteJob = async () => {
    if (!job || !onDeleteJob) return;
    if (!window.confirm(t.removeFromHistoryConfirm)) return;
    setBusyAction("deleteJob");
    try {
      await onDeleteJob(job.job_id);
    } finally {
      setBusyAction(null);
    }
  };

  const handleUsePrompt = () => {
    if (!promptToUse || !onUsePromptOnly) return;
    onUsePromptOnly(promptToUse);
    setPromptApplied(true);
    window.setTimeout(() => setPromptApplied(false), 1800);
  };

  return (
    <aside
      onClick={(e) => e.stopPropagation()}
      className="flex max-h-[46vh] w-full shrink-0 flex-col border-t border-border bg-bg/95 text-text backdrop-blur-md lg:h-full lg:max-h-none lg:w-[390px] lg:border-l lg:border-t-0 xl:w-[420px]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border bg-panel/80 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <History size={15} className="shrink-0 text-accent" />
          <h3 className="truncate text-[13px] font-bold tracking-tight text-text">
            {t.generationDetails}
          </h3>
          {source === "embedded_meta" && (
            <span className="shrink-0 rounded border border-border bg-bg-elev px-1.5 py-0.5 text-[9px] font-medium text-muted">
              {t.embeddedMetaBadge}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClosePanel}
          title={t.toggleDetails}
          className="rounded-lg border border-border p-1.5 text-muted transition-colors hover:border-border-strong hover:text-text"
        >
          <PanelRightClose size={14} />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
        {!loading && hasEditorProject && (
          <div className="space-y-2 rounded-xl border border-accent/45 bg-accent/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-accent-hover">
                <Scissors size={12} />
                {lookup?.project_filename || ".fhproj.json"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {onRestoreEditorProject && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={async () => {
                    setBusyAction("restoreProject");
                    try {
                      await onRestoreEditorProject(currentOutput);
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-accent/60 bg-accent/20 px-2.5 py-1.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/30 disabled:opacity-50"
                >
                  {busyAction === "restoreProject" ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Scissors size={12} />
                  )}
                  {t.editorRestoreFromMeta}
                </button>
              )}
              <a
                href={client.outputProjectDownloadUrl(currentOutput)}
                download={lookup?.project_filename || undefined}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] font-medium text-text transition-colors hover:border-accent/50 hover:text-accent-hover"
              >
                <Download size={12} />
                {t.editorDownloadProjectFile}
              </a>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-[12px] text-muted">
            <Loader2 size={15} className="animate-spin text-accent" />
            {t.historyLoading}
          </div>
        ) : !job ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-dashed border-border bg-panel/50 px-3.5 py-4 text-center text-[11px] text-muted">
              {t.noJobMetadata}
            </div>
            <div className="space-y-1.5 rounded-xl border border-border bg-panel/60 p-3 text-[11px]">
              <div className="truncate font-mono text-[11px] text-text" title={currentOutput.filename}>
                {currentOutput.filename}
              </div>
              <div className="flex flex-wrap gap-3 font-mono text-[10px] text-muted">
                {currentOutput.size != null && (
                  <span>
                    {t.fileSizeLabel}: <strong className="text-text">{formatBytes(currentOutput.size)}</strong>
                  </span>
                )}
                {dims && (
                  <span>
                    {dims.w}×{dims.h}
                  </span>
                )}
                {currentOutput.mtime != null && (
                  <span>
                    {t.createdAtLabel}: <strong className="text-text">{formatDate(currentOutput.mtime)}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Identity row */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {renderStatusBadge(job)}
                <span className="text-[12px] font-semibold text-text">
                  {job.workflow_name || job.workflow_id}
                </span>
                {job.batch_index != null && job.batch_total != null && (
                  <span className="rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-accent-hover">
                    #{job.batch_index}/{job.batch_total}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-faint">
                <span>{formatDate(job.created_at)}</span>
                {isJobStore && (
                  <button
                    type="button"
                    onClick={() => copyText("job_id", job.job_id)}
                    title={job.job_id}
                    className="ml-auto inline-flex items-center gap-1 rounded border border-border/70 bg-bg-elev px-1.5 py-0.5 text-[9px] text-muted transition-colors hover:border-border-strong hover:text-text"
                  >
                    {copiedKey === "job_id" ? <Check size={9} className="text-emerald-400" /> : <Copy size={9} />}
                    {job.job_id.length > 18 ? `${job.job_id.slice(0, 18)}…` : job.job_id}
                  </button>
                )}
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              {onImportJob && !isVideoEditorJob && (
                <button
                  type="button"
                  onClick={() => void onImportJob(job)}
                  title={t.importToForm}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-accent/50 bg-accent/15 px-2.5 py-1.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/25"
                >
                  <RotateCcw size={12} />
                  {t.importToForm}
                </button>
              )}
              {canUsePrompt && promptToUse && onUsePromptOnly && (
                <button
                  type="button"
                  onClick={handleUsePrompt}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] font-medium text-text transition-colors hover:border-accent/50 hover:text-accent"
                >
                  {promptApplied ? <Check size={12} className="text-emerald-400" /> : <Sparkles size={12} />}
                  {promptApplied ? t.promptApplied : t.usePromptOnly}
                </button>
              )}
              {isActive && isJobStore && onCancelJob && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleCancel()}
                  className="inline-flex items-center gap-1 rounded-lg border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-[11px] font-semibold text-danger transition-colors hover:bg-danger/20 disabled:opacity-40"
                >
                  <X size={12} />
                  {t.cancel}
                </button>
              )}
            </div>

            {/* Metrics strip */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border/70 bg-panel/60 px-2.5 py-2 text-[10px] text-muted">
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
            </div>

            {/* Error banner */}
            {job.error && (
              <div className="rounded-lg border border-danger/35 bg-danger/10 px-3 py-2 font-mono text-[11px] leading-snug text-danger break-words">
                {job.error}
              </div>
            )}

            {/* Prompt & Expanded prompt */}
            {(rawPrompt || expandedPrompt) && (
              <div className="space-y-2 rounded-lg border border-border/70 bg-bg-elev/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                    {t.promptLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText("prompt", rawPrompt || expandedPrompt)}
                    className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] text-muted transition-colors hover:border-border-strong hover:text-text"
                  >
                    {copiedKey === "prompt" ? (
                      <>
                        <Check size={9} className="text-emerald-400" />
                        {t.copied}
                      </>
                    ) : (
                      <>
                        <Copy size={9} />
                        {t.copy}
                      </>
                    )}
                  </button>
                </div>
                <div className="max-h-48 select-text overflow-y-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-text">
                  {rawPrompt || expandedPrompt}
                </div>
                {expandedPrompt && expandedPrompt !== rawPrompt && (
                  <div className="border-t border-border/60 pt-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-faint">
                        {t.expandedPromptLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText("expandedPrompt", expandedPrompt)}
                        className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] text-muted transition-colors hover:border-border-strong hover:text-text"
                      >
                        {copiedKey === "expandedPrompt" ? (
                          <>
                            <Check size={9} className="text-emerald-400" />
                            {t.copied}
                          </>
                        ) : (
                          <>
                            <Copy size={9} />
                            {t.copy}
                          </>
                        )}
                      </button>
                    </div>
                    <div className="max-h-36 select-text overflow-y-auto whitespace-pre-wrap break-words text-[10px] leading-relaxed text-muted">
                      {expandedPrompt}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Sibling outputs from this job */}
            {siblingOutputs.length > 1 && (
              <div className="space-y-1.5 rounded-lg border border-border/70 bg-panel/40 p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                  {t.jobOutputs} ({siblingOutputs.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {siblingOutputs.map((out) => {
                    const missing = out.exists === false;
                    const active = keyOf(out) === keyOf(currentOutput);
                    return (
                      <div
                        key={keyOf(out)}
                        className={`flex flex-col overflow-hidden rounded-md border bg-bg ${
                          active
                            ? "border-accent ring-1 ring-accent"
                            : "border-border hover:border-border-strong"
                        }`}
                      >
                        <button
                          type="button"
                          disabled={missing}
                          onClick={() => !missing && onNavigateOutput(out)}
                          title={missing ? t.fileRemoved : out.filename}
                          className={`relative h-14 w-14 overflow-hidden bg-bg ${
                            missing ? "cursor-default opacity-50" : "cursor-pointer"
                          }`}
                        >
                          {missing ? (
                            <div className="flex h-full w-full items-center justify-center text-faint">
                              <AlertCircle size={13} />
                            </div>
                          ) : (
                            <OutputThumb output={out} compact />
                          )}
                        </button>
                        <div className="flex items-center justify-between gap-1 border-t border-border/60 bg-panel/70 px-1 py-0.5 font-mono text-[8px] text-muted">
                          <span className="truncate">{formatBytes(out.size)}</span>
                          {!missing && (
                            <a
                              href={out.url}
                              download={out.filename}
                              onClick={(e) => e.stopPropagation()}
                              title={t.download}
                              className="text-muted hover:text-accent"
                            >
                              <Download size={9} />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Parameters */}
            {paramEntries.length > 0 && (
              <details open className="group rounded-lg border border-border/70 bg-bg-elev/40">
                <summary className="flex cursor-pointer select-none items-center gap-1.5 px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wide text-muted hover:text-text">
                  <ChevronRight size={12} className="transition-transform group-open:rotate-90" />
                  {t.parametersLabel} ({paramEntries.length})
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      copyText("params", JSON.stringify(Object.fromEntries(paramEntries), null, 2));
                    }}
                    className="ml-auto inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] font-normal normal-case tracking-normal text-muted transition-colors hover:border-border-strong hover:text-text"
                  >
                    {copiedKey === "params" ? (
                      <>
                        <Check size={9} className="text-emerald-400" />
                        {t.copied}
                      </>
                    ) : (
                      <>
                        <Copy size={9} />
                        {t.copy}
                      </>
                    )}
                  </button>
                </summary>
                <div className="flex flex-wrap gap-1.5 border-t border-border/60 px-2.5 py-2">
                  {paramEntries.map(([k, v]) => (
                    <span
                      key={k}
                      className="rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-[10px] text-muted"
                    >
                      <span className="text-faint">{k}:</span>{" "}
                      <span className="select-text text-text">{String(v)}</span>
                    </span>
                  ))}
                </div>
              </details>
            )}

            {/* Inputs used */}
            {hasInputs && (
              <div className="space-y-2 rounded-lg border border-border/70 bg-bg-elev/40 p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                  {t.inputsUsed}
                </div>
                {rawImages.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {rawImages.map((img, i) => {
                      const missing = inputExistence[img] === false;
                      return (
                        <div
                          key={`${img}-${i}`}
                          title={missing ? `${img} (${t.fileRemoved})` : img}
                          className="flex flex-col overflow-hidden rounded-md border border-border bg-bg"
                        >
                          {missing ? (
                            <div className="flex h-16 w-16 flex-col items-center justify-center gap-1 px-1 text-center text-[8px] text-faint">
                              <AlertCircle size={12} />
                              <span>{t.fileRemoved}</span>
                            </div>
                          ) : (
                            <img
                              src={inputMediaSrc(client, img)}
                              alt={img}
                              className="h-16 w-16 object-cover"
                            />
                          )}
                          <span className="max-w-16 truncate border-t border-border/60 px-1 py-0.5 font-mono text-[8px] text-faint">
                            {img}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
                {rawVideo && (
                  <div className="flex items-center gap-2 rounded-md border border-border bg-bg px-2 py-1.5 text-[10px]">
                    <Film size={13} className="shrink-0 text-accent" />
                    <span className="min-w-0 flex-1 truncate font-mono text-text" title={rawVideo}>
                      {rawVideo}
                    </span>
                    {inputExistence[rawVideo] === false && (
                      <span className="shrink-0 text-[9px] text-faint">{t.fileRemoved}</span>
                    )}
                  </div>
                )}
                {otherInputEntries.length > 0 && (
                  <div className="font-mono text-[10px] text-faint break-all">
                    {JSON.stringify(Object.fromEntries(otherInputEntries))}
                  </div>
                )}
              </div>
            )}

            {/* Text traces */}
            {textEntries.map(([label, text]) => (
              <details key={label} open className="group rounded-lg border border-border/70 bg-bg-elev/40">
                <summary className="flex cursor-pointer select-none items-center gap-1.5 px-2.5 py-2 text-[10px] font-semibold text-muted hover:text-text">
                  <ChevronRight size={12} className="transition-transform group-open:rotate-90" />
                  <span className="truncate">{label}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      copyText(`trace:${label}`, text);
                    }}
                    className="ml-auto inline-flex shrink-0 items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] font-normal text-muted transition-colors hover:border-border-strong hover:text-text"
                  >
                    {copiedKey === `trace:${label}` ? (
                      <>
                        <Check size={9} className="text-emerald-400" />
                        {t.copied}
                      </>
                    ) : (
                      <>
                        <Copy size={9} />
                        {t.copy}
                      </>
                    )}
                  </button>
                </summary>
                <pre className="max-h-44 select-text overflow-y-auto whitespace-pre-wrap break-words border-t border-border/60 px-2.5 py-2 font-mono text-[10px] leading-relaxed text-text/85">
                  {text}
                </pre>
              </details>
            ))}
          </>
        )}
      </div>

      {/* Footer */}
      {(onOpenInHistory || (isJobStore && !isActive && onDeleteJob)) && (
        <div className="flex items-center justify-between gap-2 border-t border-border bg-panel/70 px-4 py-2.5">
          {onOpenInHistory ? (
            <button
              type="button"
              onClick={() => onOpenInHistory(isJobStore && job ? job.job_id : undefined)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] font-medium text-text transition-colors hover:border-accent/50 hover:text-accent"
            >
              <History size={12} />
              {t.openInHistory}
            </button>
          ) : (
            <span />
          )}

          {isJobStore && job && !isActive && onDeleteJob && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleDeleteJob()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-danger/35 bg-danger/10 px-2.5 py-1.5 text-[11px] font-medium text-danger transition-colors hover:bg-danger/20 disabled:opacity-40"
            >
              <Trash2 size={12} />
              {t.removeFromHistory}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
