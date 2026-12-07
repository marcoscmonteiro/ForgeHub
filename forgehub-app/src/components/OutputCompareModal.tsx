import clsx from "clsx";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Columns2,
  GripVertical,
  Loader2,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ForgeHubClient, LibraryItem, OutputJobLookup } from "../api";
import { useT } from "../i18n";
import { formatBytes } from "./ActiveJobsBar";
import { isAudioFile, isVideoFile } from "./OutputThumb";

interface Props {
  client: ForgeHubClient;
  pair: [LibraryItem, LibraryItem];
  onClose: () => void;
  onToggleFavorite: (item: LibraryItem) => Promise<void>;
  onDelete: (item: LibraryItem) => Promise<void>;
}

const COMPARE_RATES = [0.5, 1, 1.5, 2] as const;

function fmtValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v.trim() || "—";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function fmtTimestamp(ts?: number): string {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString();
}

function fmtDuration(ms?: number | null): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export default function OutputCompareModal({
  client,
  pair,
  onClose,
  onToggleFavorite,
  onDelete,
}: Props) {
  const t = useT();
  const [swapped, setSwapped] = useState(false);
  const itemA = swapped ? pair[1] : pair[0];
  const itemB = swapped ? pair[0] : pair[1];

  const isImgA = !isVideoFile(itemA.filename) && !isAudioFile(itemA.filename);
  const isImgB = !isVideoFile(itemB.filename) && !isAudioFile(itemB.filename);
  const bothImages = isImgA && isImgB;
  const isVidA = isVideoFile(itemA.filename);
  const isVidB = isVideoFile(itemB.filename);
  const hasVideo = isVidA || isVidB;

  const [viewMode, setViewMode] = useState<"side" | "split">("side");
  const [splitPos, setSplitPos] = useState(50);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const splitStageRef = useRef<HTMLDivElement | null>(null);

  const [lookupA, setLookupA] = useState<OutputJobLookup | null>(null);
  const [lookupB, setLookupB] = useState<OutputJobLookup | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [onlyDiffs, setOnlyDiffs] = useState(false);
  const [metaOpen, setMetaOpen] = useState(true);

  const [favBusyKey, setFavBusyKey] = useState<string | null>(null);
  const [delBusyKey, setDelBusyKey] = useState<string | null>(null);

  const videoARef = useRef<HTMLVideoElement | null>(null);
  const videoBRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [videoLoop, setVideoLoop] = useState(true);
  const [videoRate, setVideoRate] = useState<(typeof COMPARE_RATES)[number]>(1);
  const [syncTime, setSyncTime] = useState(0);
  const [syncDuration, setSyncDuration] = useState(0);

  useEffect(() => {
    if (!bothImages && viewMode === "split") {
      setViewMode("side");
    }
  }, [bothImages, viewMode]);

  useEffect(() => {
    let active = true;
    setLoadingDiff(true);
    Promise.all([
      client.getOutputJob(pair[0]).catch((): OutputJobLookup => ({ source: "none", job: null })),
      client.getOutputJob(pair[1]).catch((): OutputJobLookup => ({ source: "none", job: null })),
    ])
      .then(([res0, res1]) => {
        if (!active) return;
        setLookupA(res0);
        setLookupB(res1);
      })
      .finally(() => {
        if (active) setLoadingDiff(false);
      });
    return () => {
      active = false;
    };
  }, [client, pair]);

  const effLookupA = swapped ? lookupB : lookupA;
  const effLookupB = swapped ? lookupA : lookupB;

  const syncVideosList = useCallback(() => {
    return [videoARef.current, videoBRef.current].filter((v): v is HTMLVideoElement => v !== null);
  }, []);

  useEffect(() => {
    for (const v of syncVideosList()) {
      v.loop = videoLoop;
      v.playbackRate = videoRate;
    }
  }, [videoLoop, videoRate, syncVideosList]);

  const togglePlaySync = useCallback(() => {
    const vids = syncVideosList();
    if (vids.length === 0) return;
    if (playing) {
      vids.forEach((v) => v.pause());
      setPlaying(false);
    } else {
      vids.forEach((v) => {
        v.playbackRate = videoRate;
        v.loop = videoLoop;
        void v.play().catch(() => {});
      });
      setPlaying(true);
    }
  }, [playing, syncVideosList, videoLoop, videoRate]);

  const restartSync = useCallback(() => {
    const vids = syncVideosList();
    vids.forEach((v) => {
      v.currentTime = 0;
    });
    setSyncTime(0);
  }, [syncVideosList]);

  const scrubSync = useCallback(
    (nextTime: number) => {
      const vids = syncVideosList();
      vids.forEach((v) => {
        if (Number.isFinite(v.duration) && v.duration > 0) {
          v.currentTime = Math.min(v.duration, Math.max(0, nextTime));
        } else {
          v.currentTime = Math.max(0, nextTime);
        }
      });
      setSyncTime(nextTime);
    },
    [syncVideosList]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) {
        return;
      }
      if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        setSwapped((v) => !v);
      } else if (e.key === " " && hasVideo) {
        e.preventDefault();
        togglePlaySync();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, hasVideo, togglePlaySync]);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = splitStageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPos(Math.max(2, Math.min(98, pct)));
  }, []);

  const diffRows = useMemo(() => {
    const jobA = effLookupA?.job ?? null;
    const jobB = effLookupB?.job ?? null;
    const rows: Array<{ key: string; label: string; a: string; b: string; diff: boolean }> = [];

    const pushRow = (key: string, label: string, valA: string, valB: string) => {
      rows.push({ key, label, a: valA, b: valB, diff: valA !== valB });
    };

    pushRow("workflow", t.compareWorkflow, itemA.workflow_name || jobA?.workflow_name || "—", itemB.workflow_name || jobB?.workflow_name || "—");
    pushRow("size", t.compareFileSize, itemA.size ? formatBytes(itemA.size) : "—", itemB.size ? formatBytes(itemB.size) : "—");
    pushRow("created", t.compareCreated, fmtTimestamp(itemA.mtime), fmtTimestamp(itemB.mtime));
    pushRow("elapsed", t.compareElapsed, fmtDuration(jobA?.elapsed_ms), fmtDuration(jobB?.elapsed_ms));
    pushRow(
      "cost",
      t.compareCost,
      jobA?.cost_usd !== null && jobA?.cost_usd !== undefined ? `$${jobA.cost_usd.toFixed(4)}` : "—",
      jobB?.cost_usd !== null && jobB?.cost_usd !== undefined ? `$${jobB.cost_usd.toFixed(4)}` : "—"
    );

    const pA = jobA?.parameters ?? {};
    const pB = jobB?.parameters ?? {};
    const paramKeys = Array.from(new Set([...Object.keys(pA), ...Object.keys(pB)])).sort();

    pushRow("prompt", t.comparePrompt, fmtValue(pA.prompt), fmtValue(pB.prompt));
    if (jobA?.parameters_expanded?.prompt || jobB?.parameters_expanded?.prompt) {
      pushRow(
        "prompt_expanded",
        t.compareExpandedPrompt,
        fmtValue(jobA?.parameters_expanded?.prompt),
        fmtValue(jobB?.parameters_expanded?.prompt)
      );
    }

    for (const pk of paramKeys) {
      if (pk === "prompt") continue;
      pushRow(`param:${pk}`, pk, fmtValue(pA[pk]), fmtValue(pB[pk]));
    }

    if ((itemA.tags?.length ?? 0) > 0 || (itemB.tags?.length ?? 0) > 0) {
      pushRow(
        "tags",
        t.libraryTags,
        (itemA.tags ?? []).map((x) => `#${x}`).join(", ") || "—",
        (itemB.tags ?? []).map((x) => `#${x}`).join(", ") || "—"
      );
    }
    if (itemA.notes || itemB.notes) {
      pushRow("notes", t.libraryNotes, itemA.notes || "—", itemB.notes || "—");
    }

    return onlyDiffs ? rows.filter((r) => r.diff) : rows;
  }, [effLookupA, effLookupB, itemA, itemB, onlyDiffs, t]);

  async function handleFav(item: LibraryItem) {
    const key = `${item.subfolder}/${item.filename}`;
    setFavBusyKey(key);
    try {
      await onToggleFavorite(item);
    } finally {
      setFavBusyKey(null);
    }
  }

  async function handleDel(item: LibraryItem) {
    const key = `${item.subfolder}/${item.filename}`;
    if (!window.confirm(`Delete ${item.filename}?`)) return;
    setDelBusyKey(key);
    try {
      await onDelete(item);
      onClose();
    } finally {
      setDelBusyKey(null);
    }
  }

  function renderPaneHeader(slot: "A" | "B", item: LibraryItem) {
    const key = `${item.subfolder}/${item.filename}`;
    return (
      <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-bg-elev/80 px-3 py-1.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={clsx(
              "rounded px-1.5 py-0.5 font-mono text-[10px] font-bold",
              slot === "A" ? "bg-accent/25 text-accent-hover" : "bg-emerald-500/20 text-emerald-300"
            )}
          >
            {slot}
          </span>
          <span className="truncate font-mono text-text" title={item.filename}>
            {item.filename}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={favBusyKey === key}
            onClick={() => void handleFav(item)}
            title={item.is_favorite ? t.libraryFavoriteRemove : t.libraryFavoriteAdd}
            className={clsx(
              "rounded-md border p-1 transition-colors disabled:opacity-40",
              item.is_favorite
                ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                : "border-border bg-panel text-muted hover:border-amber-400/40 hover:text-amber-300"
            )}
          >
            <Star size={12} className={item.is_favorite ? "fill-amber-400 text-amber-400" : ""} />
          </button>
          <button
            type="button"
            disabled={delBusyKey === key}
            onClick={() => void handleDel(item)}
            title={t.delete}
            className="rounded-md border border-border bg-panel p-1 text-muted transition-colors hover:border-danger/50 hover:text-danger disabled:opacity-40"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>
    );
  }

  function renderMediaSlot(slot: "A" | "B", item: LibraryItem) {
    const vid = isVideoFile(item.filename);
    const aud = isAudioFile(item.filename);
    const refObj = slot === "A" ? videoARef : videoBRef;

    if (vid) {
      return (
        <video
          ref={refObj}
          src={item.url}
          controls
          loop={videoLoop}
          onLoadedMetadata={(e) => {
            e.currentTarget.loop = videoLoop;
            e.currentTarget.playbackRate = videoRate;
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setSyncDuration((prev) => Math.max(prev, d));
            }
          }}
          onTimeUpdate={(e) => {
            if (slot === "A" || !isVidA) {
              setSyncTime(e.currentTarget.currentTime);
            }
          }}
          className="max-h-full max-w-full rounded-lg object-contain"
        />
      );
    }
    if (aud) {
      return (
        <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-xl border border-border bg-panel/80 p-6">
          <Music size={34} className="text-accent" />
          <audio src={item.url} controls className="w-full" />
        </div>
      );
    }
    return (
      <img
        src={item.url}
        alt={item.filename}
        draggable={false}
        className="max-h-full max-w-full select-none rounded-lg object-contain"
      />
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/88 backdrop-blur-sm"
      onClick={onClose}
      style={{ animation: "fh-fade-up .16s ease-out" }}
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-panel/90 px-4 py-2.5"
      >
        <div className="flex items-center gap-2.5 text-[13px] font-semibold text-text">
          <Columns2 size={15} className="text-accent" />
          <span>{t.compareTitle}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {bothImages && (
            <div className="inline-flex rounded-lg border border-border bg-bg-elev p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode("side")}
                className={clsx(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors",
                  viewMode === "side"
                    ? "bg-accent/20 text-accent-hover"
                    : "text-muted hover:text-text"
                )}
              >
                <Columns2 size={12} />
                {t.compareSideBySide}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("split")}
                className={clsx(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors",
                  viewMode === "split"
                    ? "bg-accent/20 text-accent-hover"
                    : "text-muted hover:text-text"
                )}
              >
                <SlidersHorizontal size={12} />
                {t.compareSplitSlider}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setSwapped((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text"
          >
            <ArrowLeftRight size={13} />
            <span>{t.compareSwap}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Esc"
            className="rounded-lg border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-border-strong hover:text-text"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Stage */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex min-h-0 flex-1 flex-col overflow-hidden p-3 sm:p-4"
      >
        {bothImages && viewMode === "split" ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-panel/60">
            <div className="grid grid-cols-2 divide-x divide-border">
              {renderPaneHeader("A", itemA)}
              {renderPaneHeader("B", itemB)}
            </div>
            <div
              ref={splitStageRef}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDraggingSplit(true);
                updateSplitFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!draggingSplit) return;
                updateSplitFromClientX(e.clientX);
              }}
              onPointerUp={() => setDraggingSplit(false)}
              onPointerCancel={() => setDraggingSplit(false)}
              className="relative flex min-h-0 flex-1 cursor-ew-resize select-none items-center justify-center overflow-hidden bg-black/50 p-3"
            >
              <img
                src={itemA.url}
                alt={itemA.filename}
                draggable={false}
                className="pointer-events-none max-h-full max-w-full object-contain"
              />
              <div
                style={{ clipPath: `inset(0 0 0 ${splitPos}%)` }}
                className="pointer-events-none absolute inset-0 flex items-center justify-center p-3"
              >
                <img
                  src={itemB.url}
                  alt={itemB.filename}
                  draggable={false}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div
                style={{ left: `${splitPos}%` }}
                className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent shadow-[0_0_10px_rgb(124_92_255/0.8)]"
              >
                <div className="absolute left-1/2 top-1/2 flex h-8 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-accent bg-panel text-accent-hover shadow-lg">
                  <GripVertical size={13} />
                </div>
              </div>
              <span className="pointer-events-none absolute left-3 top-3 rounded bg-black/70 px-2 py-0.5 font-mono text-[10px] font-bold text-accent-hover">
                A
              </span>
              <span className="pointer-events-none absolute right-3 top-3 rounded bg-black/70 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                B
              </span>
            </div>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-panel/60">
              {renderPaneHeader("A", itemA)}
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/45 p-3">
                {renderMediaSlot("A", itemA)}
              </div>
            </div>
            <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-panel/60">
              {renderPaneHeader("B", itemB)}
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/45 p-3">
                {renderMediaSlot("B", itemB)}
              </div>
            </div>
          </div>
        )}

        {/* Synchronized Video Controls */}
        {hasVideo && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-panel/85 px-3 py-2 text-[11px]">
            <button
              type="button"
              onClick={togglePlaySync}
              className="inline-flex items-center gap-1.5 rounded-lg border border-accent/50 bg-accent/15 px-3 py-1 font-medium text-accent-hover transition-colors hover:bg-accent/25"
            >
              {playing ? <Pause size={13} /> : <Play size={13} />}
              <span>{playing ? t.comparePauseSync : t.comparePlaySync}</span>
            </button>
            <button
              type="button"
              onClick={restartSync}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg-elev px-2.5 py-1 text-muted transition-colors hover:border-border-strong hover:text-text"
            >
              <RotateCcw size={12} />
              <span>{t.compareRestartSync}</span>
            </button>
            <input
              type="range"
              min={0}
              max={syncDuration || 1}
              step={0.05}
              value={Math.min(syncTime, syncDuration || 1)}
              onChange={(e) => scrubSync(Number(e.target.value))}
              className="min-w-[140px] flex-1 accent-[var(--color-accent)]"
            />
            <span className="font-mono text-[10px] tabular-nums text-muted">
              {syncTime.toFixed(1)}s / {(syncDuration || 0).toFixed(1)}s
            </span>
            <button
              type="button"
              onClick={() => setVideoLoop((v) => !v)}
              title={t.lightboxLoop}
              aria-pressed={videoLoop}
              className={clsx(
                "rounded-lg border p-1.5 transition-colors",
                videoLoop
                  ? "border-accent/60 bg-accent/15 text-accent-hover"
                  : "border-border bg-bg-elev text-muted hover:text-text"
              )}
            >
              <Repeat size={13} />
            </button>
            <button
              type="button"
              onClick={() =>
                setVideoRate((r) => {
                  const i = COMPARE_RATES.indexOf(r);
                  return COMPARE_RATES[(i + 1) % COMPARE_RATES.length];
                })
              }
              title={t.lightboxSpeed}
              className="rounded-lg border border-border bg-bg-elev px-2 py-1 font-mono text-[10px] font-semibold tabular-nums text-text transition-colors hover:border-accent/50"
            >
              {videoRate}×
            </button>
          </div>
        )}
      </div>

      {/* Collapsible Metadata Diff Footer */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="border-t border-border bg-panel/95"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-2 text-[11px]">
          <button
            type="button"
            onClick={() => setMetaOpen((v) => !v)}
            className="flex items-center gap-1.5 font-semibold text-text hover:text-accent-hover"
          >
            {metaOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            <span>{t.compareMetadataDiff}</span>
            {loadingDiff && <Loader2 size={12} className="animate-spin text-accent" />}
          </button>

          {metaOpen && (
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted hover:text-text">
              <input
                type="checkbox"
                checked={onlyDiffs}
                onChange={(e) => setOnlyDiffs(e.target.checked)}
                className="accent-[var(--color-accent)]"
              />
              <span>{t.compareOnlyDiffs}</span>
            </label>
          )}
        </div>

        {metaOpen && (
          <div className="max-h-[28vh] overflow-y-auto border-t border-border/60 px-4 py-2">
            {diffRows.length === 0 ? (
              <div className="py-3 text-center text-[11px] italic text-faint">{t.compareNoDiffs}</div>
            ) : (
              <table className="w-full table-fixed border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-border text-left text-[10px] uppercase tracking-wider text-faint">
                    <th className="w-40 py-1 pr-3 font-semibold">{t.compareField}</th>
                    <th className="py-1 pr-3 font-semibold text-accent-hover">A · {itemA.filename}</th>
                    <th className="py-1 font-semibold text-emerald-300">B · {itemB.filename}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {diffRows.map((row) => (
                    <tr
                      key={row.key}
                      className={row.diff ? "bg-amber-400/8" : ""}
                    >
                      <td className="align-top py-1.5 pr-3 font-mono text-[10px] font-medium text-muted">
                        {row.label}
                      </td>
                      <td className="align-top break-words py-1.5 pr-3 font-mono text-[10px] text-text">
                        {row.a}
                      </td>
                      <td className="align-top break-words py-1.5 font-mono text-[10px] text-text">
                        {row.b}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
