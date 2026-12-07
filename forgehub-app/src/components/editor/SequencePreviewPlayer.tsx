import clsx from "clsx";
import {
  Pause,
  Play,
  Repeat,
  SkipBack,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format, useT } from "../../i18n";
import { clamp, formatTimecode, type TimelineSegment } from "./types";

interface Props {
  segments: TimelineSegment[];
  includeAudio: boolean;
  fitMode: "contain" | "cover";
  active: boolean;
  autoPlayOnMount?: boolean;
  jumpRequest?: { index: number; seq: number } | null;
  onActiveSegmentChange?: (index: number) => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export default function SequencePreviewPlayer({
  segments,
  includeAudio,
  fitMode,
  active,
  autoPlayOnMount = false,
  jumpRequest = null,
  onActiveSegmentChange,
}: Props) {
  const t = useT();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);

  const [segIndex, setSegIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loopSequence, setLoopSequence] = useState(false);
  const [previewMuted, setPreviewMuted] = useState(false);
  const [globalTime, setGlobalTime] = useState(0);
  const [scrubbing, setScrubbing] = useState(false);

  const pendingSeekRef = useRef<number | null>(null);
  const wantPlayingRef = useRef(false);
  const lastJumpSeqRef = useRef<number>(-1);
  const initializedRef = useRef(false);

  const { offsets, totalDuration } = useMemo(() => {
    let cursor = 0;
    const list = segments.map((s) => {
      const dur = Math.max(0.05, s.endS - s.startS);
      const item = { startGlobal: cursor, endGlobal: cursor + dur, dur };
      cursor += dur;
      return item;
    });
    return { offsets: list, totalDuration: cursor };
  }, [segments]);

  const safeIndex = segments.length > 0 ? clamp(segIndex, 0, segments.length - 1) : 0;
  const curSeg = segments[safeIndex] ?? null;
  const nextSeg = segments[safeIndex + 1] ?? null;
  const curOffset = offsets[safeIndex] ?? { startGlobal: 0, endGlobal: 0, dur: 0 };

  const effectiveMuted = previewMuted || !includeAudio || Boolean(curSeg?.mute);

  useEffect(() => {
    if (safeIndex !== segIndex) {
      setSegIndex(safeIndex);
    }
  }, [safeIndex, segIndex]);

  useEffect(() => {
    onActiveSegmentChange?.(safeIndex);
  }, [safeIndex, onActiveSegmentChange]);

  // Keep DOM video.muted synced reliably across segment switches
  useEffect(() => {
    const v = videoRef.current;
    if (v) {
      v.muted = effectiveMuted;
    }
  }, [effectiveMuted, safeIndex, curSeg?.source.url]);

  // Pause immediately when leaving sequence preview or editor mode
  useEffect(() => {
    if (!active) {
      wantPlayingRef.current = false;
      const v = videoRef.current;
      if (v && !v.paused) {
        v.pause();
      }
      setPlaying(false);
    }
  }, [active]);

  const jumpToSegmentLocal = useCallback(
    (targetIdx: number, targetLocalTime: number, shouldPlay: boolean) => {
      if (segments.length === 0) return;
      const clampedIdx = clamp(targetIdx, 0, segments.length - 1);
      const targetSeg = segments[clampedIdx];
      const targetOff = offsets[clampedIdx];
      const clampedLocal = clamp(targetLocalTime, targetSeg.startS, targetSeg.endS);
      const targetGlobal = targetOff.startGlobal + (clampedLocal - targetSeg.startS);

      const v = videoRef.current;
      const sameSource = curSeg && targetSeg.source.url === curSeg.source.url;

      wantPlayingRef.current = shouldPlay;
      setGlobalTime(targetGlobal);

      if (sameSource && v && v.readyState >= 1) {
        pendingSeekRef.current = null;
        v.currentTime = clampedLocal;
        setSegIndex(clampedIdx);
        if (shouldPlay) {
          void v.play().catch(() => {});
        } else {
          v.pause();
        }
      } else {
        pendingSeekRef.current = clampedLocal;
        setSegIndex(clampedIdx);
      }
    },
    [segments, offsets, curSeg]
  );

  // Initialize start position on first mount (and optional autoplay)
  useEffect(() => {
    if (initializedRef.current || segments.length === 0) return;
    initializedRef.current = true;
    pendingSeekRef.current = segments[0].startS;
    wantPlayingRef.current = autoPlayOnMount;
    setGlobalTime(0);
  }, [segments, autoPlayOnMount]);

  // Handle explicit jump requests from timeline cards
  useEffect(() => {
    if (!jumpRequest || jumpRequest.seq === lastJumpSeqRef.current) return;
    lastJumpSeqRef.current = jumpRequest.seq;
    const idx = clamp(jumpRequest.index, 0, Math.max(0, segments.length - 1));
    const seg = segments[idx];
    if (seg) {
      jumpToSegmentLocal(idx, seg.startS, true);
    }
  }, [jumpRequest, segments, jumpToSegmentLocal]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v || !curSeg) return;
    if (v.paused || v.ended) {
      // If paused right at the end of the final segment, restart from beginning
      const isAtEnd =
        safeIndex === segments.length - 1 && v.currentTime >= curSeg.endS - 0.04;
      if (isAtEnd) {
        jumpToSegmentLocal(0, segments[0].startS, true);
        return;
      }
      if (v.currentTime < curSeg.startS || v.currentTime >= curSeg.endS - 0.03) {
        v.currentTime = curSeg.startS;
      }
      wantPlayingRef.current = true;
      void v.play().catch(() => {});
    } else {
      wantPlayingRef.current = false;
      v.pause();
    }
  }, [curSeg, safeIndex, segments, jumpToSegmentLocal]);

  // High-precision rAF boundary checker while playing
  useEffect(() => {
    if (!active || !playing || !curSeg) return;
    let rafId = 0;

    const tick = () => {
      const v = videoRef.current;
      if (!v) return;

      const tLocal = v.currentTime;
      const elapsedInSeg = clamp(tLocal - curSeg.startS, 0, curOffset.dur);
      setGlobalTime(curOffset.startGlobal + elapsedInSeg);

      if (tLocal >= curSeg.endS - 0.025 || v.ended) {
        if (safeIndex + 1 < segments.length) {
          const next = segments[safeIndex + 1];
          jumpToSegmentLocal(safeIndex + 1, next.startS, true);
          return;
        }
        if (loopSequence && segments.length > 0) {
          jumpToSegmentLocal(0, segments[0].startS, true);
          return;
        }
        wantPlayingRef.current = false;
        v.pause();
        v.currentTime = curSeg.endS;
        setPlaying(false);
        setGlobalTime(totalDuration);
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    active,
    playing,
    curSeg,
    curOffset,
    safeIndex,
    segments,
    loopSequence,
    totalDuration,
    jumpToSegmentLocal,
  ]);

  // Spacebar shortcut for play/pause when Sequence Preview is active
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      if (e.key === " ") {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, togglePlay]);

  function applyPendingSeekAndPlay(v: HTMLVideoElement) {
    v.muted = effectiveMuted;
    if (pendingSeekRef.current !== null) {
      const target = pendingSeekRef.current;
      pendingSeekRef.current = null;
      if (Math.abs(v.currentTime - target) > 0.02) {
        v.currentTime = target;
      }
    }
    if (wantPlayingRef.current && v.paused) {
      void v.play().catch(() => {});
    }
  }

  function scrubToClientX(clientX: number) {
    const el = scrubTrackRef.current;
    if (!el || totalDuration <= 0 || segments.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    const targetGlobal = ratio * totalDuration;

    let targetIdx = segments.length - 1;
    for (let i = 0; i < offsets.length; i++) {
      if (targetGlobal <= offsets[i].endGlobal || i === offsets.length - 1) {
        targetIdx = i;
        break;
      }
    }
    const localTime =
      segments[targetIdx].startS + (targetGlobal - offsets[targetIdx].startGlobal);
    jumpToSegmentLocal(targetIdx, localTime, wantPlayingRef.current || playing);
  }

  if (!curSeg) return null;

  const playheadPct = totalDuration > 0 ? clamp((globalTime / totalDuration) * 100, 0, 100) : 0;

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* Stage */}
      <div className="relative flex aspect-video max-h-[42vh] w-full items-center justify-center overflow-hidden rounded-xl border border-border bg-black/85">
        <video
          ref={videoRef}
          src={curSeg.source.url}
          preload="auto"
          playsInline
          muted={effectiveMuted}
          onLoadedMetadata={(e) => applyPendingSeekAndPlay(e.currentTarget)}
          onCanPlay={(e) => {
            if (pendingSeekRef.current !== null || (wantPlayingRef.current && e.currentTarget.paused)) {
              applyPendingSeekAndPlay(e.currentTarget);
            }
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => {
            if (!wantPlayingRef.current) {
              setPlaying(false);
            }
          }}
          onClick={togglePlay}
          className={clsx(
            "h-full w-full cursor-pointer",
            fitMode === "cover" ? "object-cover" : "object-contain"
          )}
        />

        {/* Hidden preloader for next segment when source differs */}
        {nextSeg && nextSeg.source.url !== curSeg.source.url && (
          <video
            aria-hidden="true"
            muted
            playsInline
            preload="auto"
            src={nextSeg.source.url}
            className="hidden"
          />
        )}

        {/* Active segment overlay badge */}
        <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-lg border border-white/15 bg-black/70 px-2.5 py-1 text-[10.5px] text-white backdrop-blur-sm">
          <span className="font-semibold text-accent-hover">
            {format(t.editorSequenceSegmentCounter, safeIndex + 1, segments.length)}
          </span>
          <span className="max-w-[220px] truncate font-mono text-white/85">
            {curSeg.source.filename}
          </span>
        </div>
      </div>

      {/* Unified Multi-Segment Scrub Bar */}
      <div className="select-none space-y-1.5">
        <div
          ref={scrubTrackRef}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setScrubbing(true);
            scrubToClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!scrubbing) return;
            scrubToClientX(e.clientX);
          }}
          onPointerUp={(e) => {
            if (!scrubbing) return;
            try {
              e.currentTarget.releasePointerCapture?.(e.pointerId);
            } catch {
              /* ignore */
            }
            setScrubbing(false);
          }}
          onPointerCancel={() => setScrubbing(false)}
          className="relative flex h-9 cursor-pointer touch-none overflow-hidden rounded-lg border border-border bg-bg-elev/90"
        >
          {segments.map((seg, idx) => {
            const pct = totalDuration > 0 ? (offsets[idx].dur / totalDuration) * 100 : 100 / segments.length;
            const isCur = idx === safeIndex;
            return (
              <div
                key={seg.id}
                style={{ width: `${pct}%` }}
                className={clsx(
                  "relative flex h-full items-center justify-center border-r border-border/80 px-1 text-[10px] font-mono last:border-r-0",
                  isCur
                    ? "bg-accent/25 text-accent-hover"
                    : idx % 2 === 0
                    ? "bg-panel/70 text-faint"
                    : "bg-bg-elev/70 text-faint"
                )}
              >
                <span className="truncate font-semibold">#{idx + 1}</span>
              </div>
            );
          })}

          {/* Global playhead needle */}
          <div
            style={{ left: `${playheadPct}%` }}
            className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
          >
            <div className="mx-auto -mt-1 h-2.5 w-2.5 -translate-x-[4px] rotate-45 rounded-[2px] bg-white" />
          </div>
        </div>

        <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-faint">
          <span>00:00.00</span>
          <span className="text-muted">
            {formatTimecode(globalTime)} / {formatTimecode(totalDuration)}
          </span>
          <span>{formatTimecode(totalDuration)}</span>
        </div>
      </div>

      {/* Sequence Transport Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-panel/70 px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => jumpToSegmentLocal(0, segments[0].startS, playing)}
            title={t.editorSequenceRestart}
            className="rounded-lg border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-text"
          >
            <SkipBack size={14} />
          </button>
          <button
            type="button"
            disabled={safeIndex === 0}
            onClick={() => {
              const prevIdx = Math.max(0, safeIndex - 1);
              jumpToSegmentLocal(prevIdx, segments[prevIdx].startS, playing);
            }}
            title={t.editorSequencePrev}
            className="rounded-lg border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-text disabled:opacity-35"
          >
            <StepBack size={14} />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent/60 bg-accent/20 px-3.5 py-1.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/30"
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
            <span>{playing ? "Pause" : "Play"}</span>
          </button>
          <button
            type="button"
            disabled={safeIndex >= segments.length - 1}
            onClick={() => {
              const nextIdx = Math.min(segments.length - 1, safeIndex + 1);
              jumpToSegmentLocal(nextIdx, segments[nextIdx].startS, playing);
            }}
            title={t.editorSequenceNext}
            className="rounded-lg border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-text disabled:opacity-35"
          >
            <StepForward size={14} />
          </button>

          <button
            type="button"
            onClick={() => setLoopSequence((v) => !v)}
            aria-pressed={loopSequence}
            title={t.editorSequenceLoop}
            className={clsx(
              "ml-1 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
              loopSequence
                ? "border-accent/60 bg-accent/18 text-accent-hover"
                : "border-border bg-bg-elev text-muted hover:text-text"
            )}
          >
            <Repeat size={12} />
            <span className="hidden sm:inline">{t.editorSequenceLoop}</span>
          </button>

          <button
            type="button"
            onClick={() => setPreviewMuted((v) => !v)}
            aria-pressed={previewMuted}
            title={t.editorMuteSegment}
            className={clsx(
              "rounded-lg border p-1.5 transition-colors",
              previewMuted
                ? "border-amber-400/60 bg-amber-400/15 text-amber-300"
                : "border-border bg-bg-elev text-muted hover:text-text"
            )}
          >
            {previewMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10.5px] text-muted">
          <span>
            {format(t.editorSequenceSegmentCounter, safeIndex + 1, segments.length)}
          </span>
          <span className="rounded border border-border bg-bg px-2 py-0.5 tabular-nums">
            {formatTimecode(globalTime)} / {formatTimecode(totalDuration)}
          </span>
        </div>
      </div>
    </div>
  );
}
