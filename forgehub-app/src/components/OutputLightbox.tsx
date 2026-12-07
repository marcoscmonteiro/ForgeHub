import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  ImageDown,
  Music,
  PanelRight,
  Repeat,
  Scissors,
  SkipForward,
  Star,
  StepBack,
  StepForward,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ForgeHubClient, JobRecord, OutputFile, OutputJobLookup } from "../api";
import { format, useT } from "../i18n";
import JobInspectorPanel from "./JobInspectorPanel";

interface Props {
  client: ForgeHubClient;
  output: OutputFile | null;
  outputs: OutputFile[];
  initialJob?: JobRecord | null;
  onClose: () => void;
  onNavigate: (o: OutputFile) => void;
  canReference?: boolean;
  referenceKinds?: { image?: boolean; audio?: boolean; video?: boolean };
  canUsePrompt?: boolean;
  onUseAsInput?: (file: File, remoteUrl?: string) => Promise<void>;
  onImportJob?: (job: JobRecord) => void | Promise<void>;
  onUsePromptOnly?: (prompt: string) => void;
  onCancelJob?: (jobId: string) => Promise<void>;
  onRevealInFolder?: (o: OutputFile) => void;
  onEditVideo?: (o: OutputFile) => void;
  onRestoreEditorProject?: (o: OutputFile) => void | Promise<void>;
  onToggleFavorite?: (o: OutputFile) => Promise<void>;
  onDelete?: (o: OutputFile) => Promise<void>;
  onDeleteJob?: (jobId: string) => Promise<void>;
  onOpenInHistory?: (jobId?: string) => void;
  onChanged?: () => void;
  cacheVersion?: number;
}

const INFO_OPEN_STORAGE_KEY = "forgehub.lightboxInfoOpen";
const VIDEO_LOOP_STORAGE_KEY = "forgehub.lightboxVideoLoop";
const VIDEO_RATES = [0.5, 1, 1.5, 2] as const;

function loadInfoOpenPref(): boolean {
  try {
    const raw = localStorage.getItem(INFO_OPEN_STORAGE_KEY);
    return raw === null ? true : raw !== "0";
  } catch {
    return true;
  }
}

function loadVideoLoopPref(): boolean {
  try {
    return localStorage.getItem(VIDEO_LOOP_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function kindOf(name: string): "image" | "video" | "audio" {
  return isVideo(name) ? "video" : isAudio(name) ? "audio" : "image";
}

function isVideo(name: string) {
  return /\.(mp4|webm|mov)$/i.test(name);
}

function isAudio(name: string) {
  return /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(name);
}

function keyOf(o: Pick<OutputFile, "subfolder" | "filename">) {
  return `${o.subfolder}/${o.filename}`;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

// Seek and resolve only once OUR seek has actually landed on the target time —
// a pending earlier seek (e.g. autoPlay initial seek) can also fire "seeked".
function seekVideo(v: HTMLVideoElement, target: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      v.removeEventListener("seeked", onSeeked);
      resolve();
    };
    const onSeeked = () => {
      if (!v.seeking && Math.abs(v.currentTime - target) < 0.25) finish();
    };
    const timer = setTimeout(finish, 8000);
    v.addEventListener("seeked", onSeeked);
    v.currentTime = target;
    if (!v.seeking && Math.abs(v.currentTime - target) < 0.25) finish();
  });
}

// Wait for the seeked frame to be presented — bounded: on a paused video
// requestVideoFrameCallback may never fire, so cap at 250ms.
function nextPresentedFrame(v: HTMLVideoElement): Promise<void> {
  const rvfc = (v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => void })
    .requestVideoFrameCallback;
  const wait = rvfc
    ? new Promise<void>((r) => rvfc.call(v, () => r()))
    : new Promise<void>((r) => setTimeout(r, 120));
  return Promise.race([wait, new Promise<void>((r) => setTimeout(r, 250))]).then(() => {});
}

export default function OutputLightbox({
  client,
  output,
  outputs,
  initialJob = null,
  onClose,
  onNavigate,
  canReference,
  referenceKinds,
  canUsePrompt = false,
  onUseAsInput,
  onImportJob,
  onUsePromptOnly,
  onCancelJob,
  onRevealInFolder,
  onEditVideo,
  onRestoreEditorProject,
  onToggleFavorite,
  onDelete,
  onDeleteJob,
  onOpenInHistory,
  onChanged,
  cacheVersion = 0,
}: Props) {
  const t = useT();
  const [capturing, setCapturing] = useState<"current" | "last" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingFav, setTogglingFav] = useState(false);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const [videoLoop, setVideoLoop] = useState<boolean>(loadVideoLoopPref);
  const [videoRate, setVideoRate] = useState<(typeof VIDEO_RATES)[number]>(1);

  const [infoOpen, setInfoOpen] = useState<boolean>(loadInfoOpenPref);
  const [lookup, setLookup] = useState<OutputJobLookup | null>(null);
  const [loadingJob, setLoadingJob] = useState(false);
  const [inputExistence, setInputExistence] = useState<Record<string, boolean>>({});

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cacheRef = useRef<Map<string, OutputJobLookup>>(new Map());
  const reqIdRef = useRef(0);
  const inputReqIdRef = useRef(0);

  const toggleInfoOpen = useCallback(() => {
    setInfoOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(INFO_OPEN_STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    cacheRef.current.clear();
  }, [cacheVersion]);

  const outputKey = output ? keyOf(output) : "";
  useEffect(() => {
    setDims(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
    dragOriginRef.current = null;
  }, [outputKey]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.loop = videoLoop;
    v.playbackRate = videoRate;
  }, [videoLoop, videoRate, outputKey]);

  // Fetch or resolve job details for the currently viewed output.
  useEffect(() => {
    if (!output) {
      setLookup(null);
      setLoadingJob(false);
      return;
    }

    const reqId = ++reqIdRef.current;
    const k = keyOf(output);

    if (initialJob && initialJob.outputs.some((o) => keyOf(o) === k)) {
      const seeded: OutputJobLookup = { source: "job_store", job: initialJob };
      cacheRef.current.set(k, seeded);
      setLookup(seeded);
      setLoadingJob(false);
      return;
    }

    const cached = cacheRef.current.get(k);
    if (cached) {
      setLookup(cached);
      setLoadingJob(false);
      return;
    }

    setLookup(null);
    setLoadingJob(true);
    client
      .getOutputJob(output)
      .then((res) => {
        if (reqId !== reqIdRef.current) return;
        cacheRef.current.set(k, res);
        setLookup(res);
      })
      .catch(() => {
        if (reqId !== reqIdRef.current) return;
        setLookup({ source: "none", job: null });
      })
      .finally(() => {
        if (reqId === reqIdRef.current) setLoadingJob(false);
      });
  }, [client, output, initialJob, cacheVersion]);

  // Check whether referenced input media still exists on disk.
  useEffect(() => {
    const job = lookup?.job;
    if (!job || !job.inputs) {
      setInputExistence({});
      return;
    }
    const imgs = Array.isArray(job.inputs.images)
      ? job.inputs.images.map((x) => String(x)).filter(Boolean)
      : [];
    const vid = typeof job.inputs.video === "string" && job.inputs.video ? [job.inputs.video] : [];
    const toCheck = [...imgs, ...vid];
    if (toCheck.length === 0) {
      setInputExistence({});
      return;
    }
    const reqId = ++inputReqIdRef.current;
    client
      .checkInputsExist(toCheck)
      .then((res) => {
        if (reqId === inputReqIdRef.current) setInputExistence(res);
      })
      .catch(() => {
        if (reqId === inputReqIdRef.current) setInputExistence({});
      });
  }, [client, lookup]);

  const lbIdx = output ? outputs.findIndex((o) => keyOf(o) === keyOf(output)) : -1;

  const step = useCallback(
    (delta: number) => {
      if (!output || outputs.length < 2) return;
      const idx = outputs.findIndex((o) => keyOf(o) === keyOf(output));
      if (idx === -1) return;
      onNavigate(outputs[(idx + delta + outputs.length) % outputs.length]);
    },
    [output, outputs, onNavigate]
  );

  const handleToggleFavorite = useCallback(async () => {
    if (!output || !onToggleFavorite || togglingFav) return;
    setTogglingFav(true);
    try {
      await onToggleFavorite(output);
    } finally {
      setTogglingFav(false);
    }
  }, [output, onToggleFavorite, togglingFav]);

  const adjustZoom = useCallback((delta: number) => {
    setZoom((prev) => {
      const next = Math.max(1, Math.min(6, Math.round((prev + delta) * 100) / 100));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const toggleVideoLoop = useCallback(() => {
    setVideoLoop((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(VIDEO_LOOP_STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const cycleVideoRate = useCallback(() => {
    setVideoRate((prev) => {
      const idx = VIDEO_RATES.indexOf(prev);
      return VIDEO_RATES[(idx + 1) % VIDEO_RATES.length];
    });
  }, []);

  const stepFrame = useCallback((delta: -1 | 1) => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : Infinity;
    v.currentTime = Math.max(0, Math.min(dur, v.currentTime + delta / 30));
  }, []);

  useEffect(() => {
    if (!output) return;
    const isVid = isVideo(output.filename);
    const isImg = !isVid && !isAudio(output.filename);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (isEditableTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      } else if (e.key === "i" || e.key === "I") {
        e.preventDefault();
        toggleInfoOpen();
      } else if ((e.key === "f" || e.key === "F") && onToggleFavorite) {
        e.preventDefault();
        void handleToggleFavorite();
      } else if (isImg && (e.key === "+" || e.key === "=")) {
        e.preventDefault();
        adjustZoom(0.25);
      } else if (isImg && e.key === "-") {
        e.preventDefault();
        adjustZoom(-0.25);
      } else if (isImg && e.key === "0") {
        e.preventDefault();
        resetZoom();
      } else if (isVid && e.key === ",") {
        e.preventDefault();
        stepFrame(-1);
      } else if (isVid && e.key === ".") {
        e.preventDefault();
        stepFrame(1);
      } else if (isVid && (e.key === "l" || e.key === "L")) {
        e.preventDefault();
        toggleVideoLoop();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [
    output,
    onClose,
    step,
    toggleInfoOpen,
    onToggleFavorite,
    handleToggleFavorite,
    adjustZoom,
    resetZoom,
    stepFrame,
    toggleVideoLoop,
  ]);

  async function useAsInput(e: React.MouseEvent | null, o: OutputFile) {
    e?.stopPropagation();
    try {
      const blob = await (await fetch(o.url)).blob();
      await onUseAsInput?.(new File([blob], o.filename, { type: blob.type }), o.remote_url ?? undefined);
    } catch {
      /* parent surfaces errors */
    }
  }

  async function remove() {
    if (!output || !onDelete) return;
    const msg = output.is_favorite
      ? format(t.libraryDeleteFavoritesConfirm, 1)
      : `Delete ${output.filename}?`;
    if (!window.confirm(msg)) return;
    setDeleting(true);
    const currentKey = keyOf(output);
    const remaining = outputs.filter((o) => keyOf(o) !== currentKey);
    try {
      await onDelete(output);
      cacheRef.current.delete(currentKey);
      if (remaining.length > 0 && lbIdx >= 0) {
        onNavigate(remaining[lbIdx % remaining.length]);
      } else {
        onClose();
      }
      onChanged?.();
    } catch {
      /* parent surfaces errors */
    } finally {
      setDeleting(false);
    }
  }

  const refreshCurrentLookup = useCallback(async () => {
    if (!output) return;
    const k = keyOf(output);
    cacheRef.current.delete(k);
    const reqId = ++reqIdRef.current;
    setLoadingJob(true);
    try {
      const res = await client.getOutputJob(output);
      if (reqId !== reqIdRef.current) return;
      cacheRef.current.set(k, res);
      setLookup(res);
    } catch {
      if (reqId === reqIdRef.current) setLookup({ source: "none", job: null });
    } finally {
      if (reqId === reqIdRef.current) setLoadingJob(false);
    }
  }, [client, output]);

  const handleCancelJob = useCallback(
    async (jobId: string) => {
      if (!onCancelJob) return;
      await onCancelJob(jobId);
      cacheRef.current.clear();
      await refreshCurrentLookup();
    },
    [onCancelJob, refreshCurrentLookup]
  );

  const handleDeleteJob = useCallback(
    async (jobId: string) => {
      if (!onDeleteJob) return;
      await onDeleteJob(jobId);
      cacheRef.current.clear();
      await refreshCurrentLookup();
    },
    [onDeleteJob, refreshCurrentLookup]
  );

  async function captureFrame(position: "current" | "last") {
    const v = videoRef.current;
    if (!v || !output) return;
    setCapturing(position);
    try {
      if (position === "last") {
        if (!Number.isFinite(v.duration) || v.duration <= 0) return;
        const lastTime = Math.max(0, v.duration - 1 / 30);
        // A seek on a paused video may never settle in this engine — keep
        // playback running until the target lands, then freeze and capture.
        await v.play().catch(() => {});
        await seekVideo(v, lastTime);
        v.pause();
        await nextPresentedFrame(v);
      } else {
        v.pause();
      }
      const canvas = document.createElement("canvas");
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      canvas.getContext("2d")?.drawImage(v, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
      if (blob) {
        const suffix = position === "last" ? "_last-frame.jpg" : "_frame.jpg";
        await onUseAsInput?.(new File([blob], output.filename.replace(/\.\w+$/, suffix), { type: "image/jpeg" }));
      }
    } finally {
      setCapturing(null);
    }
  }

  if (!output) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-sm lg:flex-row"
      onClick={onClose}
      style={{ animation: "fh-fade-up .18s ease-out" }}
    >
      {/* Left Media Stage */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center p-4 sm:p-6">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          title="Esc"
          className="absolute right-4 top-4 z-10 rounded-full border border-border bg-panel/80 p-2 text-muted backdrop-blur-md transition-colors hover:border-border-strong hover:text-text"
        >
          <X size={18} />
        </button>

        {outputs.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                step(-1);
              }}
              className="absolute left-3 top-1/2 z-10 -translate-y-1/2 rounded-full border border-border bg-panel/80 p-2 text-muted backdrop-blur-md transition-all hover:border-accent/50 hover:text-text"
              title={t.previous}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                step(1);
              }}
              className="absolute right-3 top-1/2 z-10 -translate-y-1/2 rounded-full border border-border bg-panel/80 p-2 text-muted backdrop-blur-md transition-all hover:border-accent/50 hover:text-text"
              title={t.next}
            >
              <ChevronRight size={20} />
            </button>
          </>
        )}

        <div
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-full max-w-full flex-col items-center"
        >
          {isVideo(output.filename) ? (
            <video
              ref={videoRef}
              src={output.url}
              controls
              autoPlay
              loop={videoLoop}
              onLoadedMetadata={(e) => {
                e.currentTarget.loop = videoLoop;
                e.currentTarget.playbackRate = videoRate;
                setDims({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight });
              }}
              className="max-h-[calc(100vh-145px)] max-w-full rounded-xl ring-1 ring-border-strong shadow-[var(--shadow-pop)]"
            />
          ) : isAudio(output.filename) ? (
            <div className="flex w-[min(70vw,540px)] flex-col items-center gap-4 rounded-xl border border-border bg-panel/90 px-6 py-8 shadow-[var(--shadow-pop)]">
              <Music size={40} className="text-accent" />
              <audio src={output.url} controls autoPlay className="w-full" />
            </div>
          ) : (
            <div
              onWheel={(e) => {
                e.preventDefault();
                adjustZoom(e.deltaY < 0 ? 0.25 : -0.25);
              }}
              onDoubleClick={() => {
                if (zoom > 1) resetZoom();
                else setZoom(2);
              }}
              onPointerDown={(e) => {
                if (zoom <= 1) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setIsDragging(true);
                dragOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
              }}
              onPointerMove={(e) => {
                if (!isDragging || !dragOriginRef.current) return;
                setPan({
                  x: dragOriginRef.current.panX + (e.clientX - dragOriginRef.current.x),
                  y: dragOriginRef.current.panY + (e.clientY - dragOriginRef.current.y),
                });
              }}
              onPointerUp={() => {
                setIsDragging(false);
                dragOriginRef.current = null;
              }}
              onPointerCancel={() => {
                setIsDragging(false);
                dragOriginRef.current = null;
              }}
              className={`overflow-hidden rounded-xl ring-1 ring-border-strong shadow-[var(--shadow-pop)] ${
                zoom > 1
                  ? isDragging
                    ? "cursor-grabbing touch-none"
                    : "cursor-grab touch-none"
                  : "cursor-zoom-in"
              }`}
            >
              <img
                src={output.url}
                alt={output.filename}
                draggable={false}
                onLoad={(e) =>
                  setDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
                }
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transition: isDragging ? "none" : "transform 120ms ease-out",
                }}
                className="max-h-[calc(100vh-145px)] max-w-full select-none"
              />
            </div>
          )}

          {/* Media Action Bar */}
          <div className="mx-auto mt-3 flex w-fit max-w-full flex-wrap items-center justify-center gap-2 rounded-xl border border-border bg-panel/90 px-3 py-2 text-[12px] text-muted shadow-[var(--shadow-pop)] backdrop-blur-md">
            {lbIdx >= 0 && outputs.length > 1 && (
              <span className="rounded-md border border-border bg-bg-elev px-1.5 py-0.5 text-[10px] tabular-nums text-faint">
                {lbIdx + 1}/{outputs.length}
              </span>
            )}
            <span className="max-w-52 truncate font-mono text-[11px]">{output.filename}</span>
            {dims && (
              <span className="rounded-md border border-border bg-bg-elev px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted">
                {dims.w}×{dims.h}
              </span>
            )}
            {!isVideo(output.filename) && !isAudio(output.filename) && (
              <div className="flex items-center overflow-hidden rounded-lg border border-border bg-bg-elev">
                <button
                  type="button"
                  onClick={() => adjustZoom(-0.25)}
                  disabled={zoom <= 1}
                  title={t.lightboxZoomOut}
                  className="px-2 py-1.5 text-muted transition-colors hover:text-text disabled:opacity-35"
                >
                  <ZoomOut size={13} />
                </button>
                <button
                  type="button"
                  onClick={resetZoom}
                  title={t.lightboxZoomReset}
                  className="border-x border-border px-2 py-1 font-mono text-[10px] tabular-nums text-text hover:text-accent"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => adjustZoom(0.25)}
                  disabled={zoom >= 6}
                  title={t.lightboxZoomIn}
                  className="px-2 py-1.5 text-muted transition-colors hover:text-text disabled:opacity-35"
                >
                  <ZoomIn size={13} />
                </button>
              </div>
            )}
            {isVideo(output.filename) && (
              <div className="flex items-center gap-1">
                <div className="flex items-center overflow-hidden rounded-lg border border-border bg-bg-elev">
                  <button
                    type="button"
                    onClick={() => stepFrame(-1)}
                    title={t.lightboxPrevFrame}
                    className="px-2 py-1.5 text-muted transition-colors hover:text-text"
                  >
                    <StepBack size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepFrame(1)}
                    title={t.lightboxNextFrame}
                    className="border-l border-border px-2 py-1.5 text-muted transition-colors hover:text-text"
                  >
                    <StepForward size={13} />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={toggleVideoLoop}
                  title={t.lightboxLoop}
                  aria-pressed={videoLoop}
                  className={`rounded-lg border p-1.5 transition-colors ${
                    videoLoop
                      ? "border-accent/60 bg-accent/15 text-accent-hover"
                      : "border-border bg-bg-elev text-muted hover:text-text"
                  }`}
                >
                  <Repeat size={13} />
                </button>
                <button
                  type="button"
                  onClick={cycleVideoRate}
                  title={t.lightboxSpeed}
                  className="rounded-lg border border-border bg-bg-elev px-2 py-1 font-mono text-[10px] font-semibold tabular-nums text-text transition-colors hover:border-accent/50 hover:text-accent"
                >
                  {videoRate}×
                </button>
              </div>
            )}
            {canReference && isVideo(output.filename) && (
              <>
                <button
                  type="button"
                  onClick={() => captureFrame("current")}
                  disabled={capturing !== null}
                  className="flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 font-medium text-accent transition-colors hover:bg-accent/20 hover:shadow-[0_0_12px_rgb(124_92_255/0.2)] disabled:opacity-50"
                >
                  <Camera size={15} />
                  {capturing === "current" ? t.capturing : t.setCurrentFrame}
                </button>
                <button
                  type="button"
                  onClick={() => captureFrame("last")}
                  disabled={capturing !== null}
                  className="flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 font-medium text-accent transition-colors hover:bg-accent/20 hover:shadow-[0_0_12px_rgb(124_92_255/0.2)] disabled:opacity-50"
                >
                  <SkipForward size={15} />
                  {capturing === "last" ? t.capturing : t.setLastFrame}
                </button>
              </>
            )}
            {canReference &&
              (referenceKinds ? !!referenceKinds[kindOf(output.filename)] : !isVideo(output.filename)) && (
                <button
                  type="button"
                  onClick={() => useAsInput(null, output)}
                  className="flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 font-medium text-accent transition-colors hover:bg-accent/20 hover:shadow-[0_0_12px_rgb(124_92_255/0.2)]"
                >
                  <ImageDown size={15} />
                  {t.useAsRef}
                </button>
              )}
            {onToggleFavorite && (
              <button
                type="button"
                onClick={() => void handleToggleFavorite()}
                disabled={togglingFav}
                title={output.is_favorite ? t.libraryFavoriteRemove : t.libraryFavoriteAdd}
                aria-pressed={!!output.is_favorite}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors disabled:opacity-50 ${
                  output.is_favorite
                    ? "border-amber-400/50 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25"
                    : "border-border bg-bg-elev text-muted hover:border-amber-400/40 hover:text-amber-300"
                }`}
              >
                <Star size={15} className={output.is_favorite ? "fill-amber-400 text-amber-400" : ""} />
              </button>
            )}
            {onEditVideo && isVideo(output.filename) && (
              <button
                type="button"
                onClick={() => onEditVideo(output)}
                title={t.libraryEditVideo}
                className="flex items-center gap-1.5 rounded-lg border border-accent/50 bg-accent/15 px-2.5 py-1.5 font-medium text-accent-hover transition-colors hover:bg-accent/25"
              >
                <Scissors size={15} />
              </button>
            )}
            {onRevealInFolder && (
              <button
                type="button"
                onClick={() => onRevealInFolder(output)}
                title={t.libraryShowInFolder}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 font-medium text-muted transition-colors hover:border-accent/50 hover:text-text"
              >
                <FolderOpen size={15} />
              </button>
            )}
            <a
              href={output.url}
              download={output.filename}
              className="flex items-center gap-2 rounded-lg border border-border bg-bg-elev px-3 py-1.5 font-medium text-text transition-colors hover:border-accent/50 hover:text-accent"
            >
              <Download size={15} />
              {t.download}
            </a>
            {onDelete && (
              <button
                type="button"
                onClick={remove}
                disabled={deleting}
                className="flex items-center gap-2 rounded-lg border border-danger/40 bg-danger/15 px-3 py-1.5 font-medium text-danger transition-colors hover:bg-danger/25 disabled:opacity-40"
              >
                <Trash2 size={15} />
                {t.delete}
              </button>
            )}
            <button
              type="button"
              onClick={toggleInfoOpen}
              title={t.toggleDetails}
              aria-pressed={infoOpen}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                infoOpen
                  ? "border-accent/60 bg-accent/15 text-accent-hover"
                  : "border-border bg-bg-elev text-muted hover:border-border-strong hover:text-text"
              }`}
            >
              <PanelRight size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Right Job Inspector Panel */}
      {infoOpen && (
        <JobInspectorPanel
          client={client}
          currentOutput={output}
          dims={dims}
          lookup={lookup}
          loading={loadingJob}
          inputExistence={inputExistence}
          canUsePrompt={canUsePrompt}
          onClosePanel={toggleInfoOpen}
          onNavigateOutput={onNavigate}
          onImportJob={onImportJob}
          onUsePromptOnly={onUsePromptOnly}
          onCancelJob={onCancelJob ? handleCancelJob : undefined}
          onDeleteJob={onDeleteJob ? handleDeleteJob : undefined}
          onOpenInHistory={onOpenInHistory}
          onRestoreEditorProject={onRestoreEditorProject}
        />
      )}
    </div>,
    document.body
  );
}
