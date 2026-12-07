import clsx from "clsx";
import {
  AlertTriangle,
  Blend,
  Pause,
  Play,
  Repeat,
  ScissorsLineDashed,
  SkipBack,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OutputFile } from "../../api";
import { format, useT } from "../../i18n";
import FrameCaptureMenu, { type FrameCaptureAction } from "./FrameCaptureMenu";
import {
  clamp,
  computeSequenceTimeline,
  formatTimecode,
  type TimelineSegment,
} from "./types";

interface Props {
  segments: TimelineSegment[];
  includeAudio: boolean;
  fitMode: "contain" | "cover";
  active: boolean;
  autoPlayOnMount?: boolean;
  jumpRequest?: { index: number; seq: number } | null;
  onActiveSegmentChange?: (index: number) => void;
  onSplitSegment?: (segId: string, splitLocalTimeS: number) => void;
  onCaptureFrame?: (target: { source: OutputFile; timeS: number }, action: FrameCaptureAction) => void;
  capturingFrame?: boolean;
  canUseImageInWorkflow?: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function resetDeckVisuals(v: HTMLVideoElement | null, isActive: boolean) {
  if (!v) return;
  v.style.opacity = isActive ? "1" : "0";
  v.style.clipPath = "";
  v.style.transform = "";
  v.style.zIndex = isActive ? "2" : "1";
  v.style.pointerEvents = isActive ? "auto" : "none";
}

function computeFadeAlpha(elapsed: number, effDur: number, fadeInS: number, fadeOutS: number): number {
  const maxFade = effDur * 0.5;
  const fi = fadeInS > 0.01 ? Math.min(fadeInS, maxFade) : 0;
  const fo = fadeOutS > 0.01 ? Math.min(fadeOutS, maxFade) : 0;
  let alpha = 1;
  if (fi > 0 && elapsed < fi) {
    alpha = Math.min(alpha, clamp(elapsed / fi, 0, 1));
  }
  if (fo > 0 && elapsed > effDur - fo) {
    alpha = Math.min(alpha, clamp((effDur - elapsed) / fo, 0, 1));
  }
  return alpha;
}

export default function SequencePreviewPlayer({
  segments,
  includeAudio,
  fitMode,
  active,
  autoPlayOnMount = false,
  jumpRequest = null,
  onActiveSegmentChange,
  onSplitSegment,
  onCaptureFrame,
  capturingFrame = false,
  canUseImageInWorkflow = false,
}: Props) {
  const t = useT();
  const deck0Ref = useRef<HTMLVideoElement | null>(null);
  const deck1Ref = useRef<HTMLVideoElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);

  const [segIndex, setSegIndex] = useState(0);
  const [activeDeck, setActiveDeck] = useState<0 | 1>(0);
  const activeDeckRef = useRef<0 | 1>(0);

  const [playing, setPlaying] = useState(false);
  const [loopSequence, setLoopSequence] = useState(false);
  const [previewMuted, setPreviewMuted] = useState(false);
  const [globalTime, setGlobalTime] = useState(0);
  const [localTime, setLocalTime] = useState(() => segments[0]?.startS ?? 0);
  const [scrubbing, setScrubbing] = useState(false);

  const pendingSeekRef = useRef<[number | null, number | null]>([null, null]);
  const wantPlayingRef = useRef(false);
  const lastJumpSeqRef = useRef<number>(-1);
  const initializedRef = useRef(false);
  const boomerangPassRef = useRef<0 | 1>(0);
  const standbyStartedRef = useRef(false);

  const { offsets, totalDuration } = useMemo(
    () => computeSequenceTimeline(segments),
    [segments]
  );

  const totalEffSum = useMemo(
    () => offsets.reduce((acc, o) => acc + o.effDur, 0),
    [offsets]
  );

  const safeIndex = segments.length > 0 ? clamp(segIndex, 0, segments.length - 1) : 0;
  const curSeg = segments[safeIndex] ?? null;
  const nextSeg = segments[safeIndex + 1] ?? null;
  const curOffset = offsets[safeIndex] ?? {
    rawDur: 0,
    effDur: 0,
    startGlobal: 0,
    endGlobal: 0,
    transOutType: "none" as const,
    transOutDur: 0,
  };

  const getDeckEl = useCallback(
    (deck: 0 | 1): HTMLVideoElement | null => (deck === 0 ? deck0Ref.current : deck1Ref.current),
    []
  );

  const segBaseVol = useCallback(
    (seg: TimelineSegment | null) => {
      if (!seg || previewMuted || !includeAudio || seg.mute) return 0;
      return clamp(seg.volume ?? 1, 0, 1);
    },
    [previewMuted, includeAudio]
  );

  useEffect(() => {
    activeDeckRef.current = activeDeck;
  }, [activeDeck]);

  useEffect(() => {
    if (safeIndex !== segIndex) {
      setSegIndex(safeIndex);
    }
  }, [safeIndex, segIndex]);

  useEffect(() => {
    onActiveSegmentChange?.(safeIndex);
  }, [safeIndex, onActiveSegmentChange]);

  // Keep active deck audio + playbackRate synced with effects
  useEffect(() => {
    const v = getDeckEl(activeDeck);
    if (!v || !curSeg) return;
    const vol = segBaseVol(curSeg);
    v.muted = vol <= 0;
    v.volume = vol;
    v.playbackRate = clamp(curSeg.speed || 1, 0.25, 4);
  }, [activeDeck, curSeg, getDeckEl, segBaseVol]);

  // Preload & pre-seek standby deck whenever nextSeg or activeDeck updates
  useEffect(() => {
    const standbyIdx: 0 | 1 = activeDeck === 0 ? 1 : 0;
    const standby = getDeckEl(standbyIdx);
    standbyStartedRef.current = false;
    resetDeckVisuals(getDeckEl(activeDeck), true);
    resetDeckVisuals(standby, false);

    if (!standby || !nextSeg) {
      pendingSeekRef.current[standbyIdx] = null;
      if (standby && !standby.paused) standby.pause();
      return;
    }

    if (!standby.paused) standby.pause();
    const nVol = segBaseVol(nextSeg);
    standby.muted = nVol <= 0;
    standby.volume = nVol;
    standby.playbackRate = clamp(nextSeg.speed || 1, 0.25, 4);

    if (standby.readyState >= 1) {
      pendingSeekRef.current[standbyIdx] = null;
      if (Math.abs(standby.currentTime - nextSeg.startS) > 0.03) {
        standby.currentTime = nextSeg.startS;
      }
    } else {
      pendingSeekRef.current[standbyIdx] = nextSeg.startS;
    }
  }, [activeDeck, nextSeg, getDeckEl, segBaseVol]);

  // Pause both decks immediately when leaving sequence preview or editor mode
  useEffect(() => {
    if (!active) {
      wantPlayingRef.current = false;
      standbyStartedRef.current = false;
      deck0Ref.current?.pause();
      deck1Ref.current?.pause();
      setPlaying(false);
    }
  }, [active]);

  const jumpToSegmentLocal = useCallback(
    (
      targetIdx: number,
      targetLocalTime: number,
      shouldPlay: boolean,
      targetBoomerangPass: 0 | 1 = 0
    ) => {
      if (segments.length === 0) return;
      const clampedIdx = clamp(targetIdx, 0, segments.length - 1);
      const targetSeg = segments[clampedIdx];
      const targetOff = offsets[clampedIdx];
      const clampedLocal = clamp(targetLocalTime, targetSeg.startS, targetSeg.endS);

      const passOffset =
        targetSeg.direction === "boomerang" && targetBoomerangPass === 1 ? targetOff.rawDur : 0;
      const elapsedEff = (clampedLocal - targetSeg.startS + passOffset) / clamp(targetSeg.speed || 1, 0.25, 4);
      const targetGlobal = targetOff.startGlobal + clamp(elapsedEff, 0, targetOff.effDur);

      const aDeck = activeDeckRef.current;
      const sDeck: 0 | 1 = aDeck === 0 ? 1 : 0;
      const activeEl = getDeckEl(aDeck);
      const standbyEl = getDeckEl(sDeck);

      if (standbyEl && !standbyEl.paused) standbyEl.pause();
      standbyStartedRef.current = false;
      boomerangPassRef.current = targetBoomerangPass;
      resetDeckVisuals(activeEl, true);
      resetDeckVisuals(standbyEl, false);

      const sameSource = curSeg && targetSeg.source.url === curSeg.source.url;
      wantPlayingRef.current = shouldPlay;
      setGlobalTime(targetGlobal);
      setLocalTime(clampedLocal);

      if (sameSource && activeEl && activeEl.readyState >= 1) {
        pendingSeekRef.current[aDeck] = null;
        activeEl.currentTime = clampedLocal;
        activeEl.playbackRate = clamp(targetSeg.speed || 1, 0.25, 4);
        const vol = segBaseVol(targetSeg);
        activeEl.muted = vol <= 0;
        activeEl.volume = vol;
        setSegIndex(clampedIdx);
        if (shouldPlay) {
          void activeEl.play().catch(() => {});
        } else {
          activeEl.pause();
        }
      } else {
        pendingSeekRef.current[aDeck] = clampedLocal;
        setSegIndex(clampedIdx);
      }
    },
    [segments, offsets, curSeg, getDeckEl, segBaseVol]
  );

  // Initialize start position on first mount (and optional autoplay)
  useEffect(() => {
    if (initializedRef.current || segments.length === 0) return;
    initializedRef.current = true;
    boomerangPassRef.current = 0;
    pendingSeekRef.current[activeDeckRef.current] = segments[0].startS;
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
      jumpToSegmentLocal(idx, seg.startS, true, 0);
    }
  }, [jumpRequest, segments, jumpToSegmentLocal]);

  const togglePlay = useCallback(() => {
    const v = getDeckEl(activeDeckRef.current);
    if (!v || !curSeg) return;
    if (v.paused || v.ended) {
      const isAtEnd =
        safeIndex === segments.length - 1 &&
        v.currentTime >= curSeg.endS - 0.04 &&
        (curSeg.direction !== "boomerang" || boomerangPassRef.current === 1);
      if (isAtEnd) {
        jumpToSegmentLocal(0, segments[0].startS, true, 0);
        return;
      }
      if (v.currentTime < curSeg.startS || v.currentTime >= curSeg.endS - 0.03) {
        v.currentTime = curSeg.startS;
      }
      v.playbackRate = clamp(curSeg.speed || 1, 0.25, 4);
      wantPlayingRef.current = true;
      void v.play().catch(() => {});
    } else {
      wantPlayingRef.current = false;
      v.pause();
      const sEl = getDeckEl(activeDeckRef.current === 0 ? 1 : 0);
      if (sEl && !sEl.paused) sEl.pause();
    }
  }, [curSeg, safeIndex, segments, getDeckEl, jumpToSegmentLocal]);

  // High-precision Dual-Deck rAF playback loop (speed, boomerang, fades, live transitions)
  useEffect(() => {
    if (!active || !playing || !curSeg) return;
    let rafId = 0;

    const tick = () => {
      const aDeck = activeDeckRef.current;
      const sDeck: 0 | 1 = aDeck === 0 ? 1 : 0;
      const v = getDeckEl(aDeck);
      const standby = getDeckEl(sDeck);
      if (!v) return;

      const spd = clamp(curSeg.speed || 1, 0.25, 4);
      if (Math.abs(v.playbackRate - spd) > 0.01) {
        v.playbackRate = spd;
      }

      const tLocal = v.currentTime;
      setLocalTime(tLocal);

      // Boomerang half-way loop simulation
      if (
        curSeg.direction === "boomerang" &&
        boomerangPassRef.current === 0 &&
        tLocal >= curSeg.endS - 0.025
      ) {
        boomerangPassRef.current = 1;
        v.currentTime = curSeg.startS;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const rawDone =
        (curSeg.direction === "boomerang" && boomerangPassRef.current === 1 ? curOffset.rawDur : 0) +
        clamp(tLocal - curSeg.startS, 0, curOffset.rawDur);
      const elapsedEff = clamp(rawDone / spd, 0, curOffset.effDur);
      setGlobalTime(curOffset.startGlobal + elapsedEff);

      const fadeAlpha = computeFadeAlpha(
        elapsedEff,
        curOffset.effDur,
        curSeg.fadeInS,
        curSeg.fadeOutS
      );
      const outBaseVol = segBaseVol(curSeg);

      // Transition overlap handling
      const transDur = curOffset.transOutDur;
      const transType = curOffset.transOutType;
      const remaining = curOffset.effDur - elapsedEff;
      const inTransition =
        nextSeg !== null &&
        standby !== null &&
        transType !== "none" &&
        transDur >= 0.05 &&
        remaining <= transDur;

      if (inTransition && standby && nextSeg) {
        const p = clamp(1 - remaining / transDur, 0, 1);
        const nextVol = segBaseVol(nextSeg);
        if (!standbyStartedRef.current) {
          standbyStartedRef.current = true;
          standby.playbackRate = clamp(nextSeg.speed || 1, 0.25, 4);
          if (Math.abs(standby.currentTime - nextSeg.startS) > 0.05 && standby.readyState >= 1) {
            standby.currentTime = nextSeg.startS;
          }
          standby.muted = nextVol * p <= 0;
          standby.volume = clamp(nextVol * p, 0, 1);
          if (standby.paused) {
            void standby.play().catch(() => {});
          }
        } else {
          standby.muted = nextVol * p <= 0;
          standby.volume = clamp(nextVol * p, 0, 1);
        }

        v.muted = outBaseVol * fadeAlpha * (1 - p) <= 0;
        v.volume = clamp(outBaseVol * fadeAlpha * (1 - p), 0, 1);

        // Apply visual CSS transition directly to DOM elements
        standby.style.zIndex = "2";
        v.style.zIndex = "1";
        standby.style.pointerEvents = "none";
        v.style.pointerEvents = "auto";
        if (transType === "fadeblack") {
          v.style.opacity = String(clamp(1 - p * 2, 0, 1) * fadeAlpha);
          standby.style.opacity = String(clamp(p * 2 - 1, 0, 1));
          v.style.clipPath = "";
          standby.style.clipPath = "";
          v.style.transform = "";
          standby.style.transform = "";
        } else if (transType === "wipeleft") {
          v.style.opacity = String(fadeAlpha);
          standby.style.opacity = "1";
          standby.style.clipPath = `inset(0 0 0 ${(1 - p) * 100}%)`;
          v.style.clipPath = "";
          v.style.transform = "";
          standby.style.transform = "";
        } else if (transType === "wiperight") {
          v.style.opacity = String(fadeAlpha);
          standby.style.opacity = "1";
          standby.style.clipPath = `inset(0 ${(1 - p) * 100}% 0 0)`;
          v.style.clipPath = "";
          v.style.transform = "";
          standby.style.transform = "";
        } else if (transType === "slideleft") {
          v.style.opacity = String(fadeAlpha);
          standby.style.opacity = "1";
          v.style.transform = `translateX(${-p * 100}%)`;
          standby.style.transform = `translateX(${(1 - p) * 100}%)`;
          v.style.clipPath = "";
          standby.style.clipPath = "";
        } else {
          // fade / dissolve
          v.style.opacity = String(fadeAlpha);
          standby.style.opacity = String(p);
          v.style.clipPath = "";
          standby.style.clipPath = "";
          v.style.transform = "";
          standby.style.transform = "";
        }
      } else {
        v.style.opacity = String(fadeAlpha);
        v.style.clipPath = "";
        v.style.transform = "";
        v.style.zIndex = "2";
        v.muted = outBaseVol * fadeAlpha <= 0;
        v.volume = clamp(outBaseVol * fadeAlpha, 0, 1);
      }

      const atEndOfRaw = tLocal >= curSeg.endS - 0.025 || v.ended;
      const finishedSegment =
        atEndOfRaw && (curSeg.direction !== "boomerang" || boomerangPassRef.current === 1);

      if (finishedSegment) {
        if (safeIndex + 1 < segments.length && nextSeg) {
          // Promote standby deck cleanly to active deck!
          const promotedDeck = sDeck;
          v.pause();
          resetDeckVisuals(v, false);
          resetDeckVisuals(standby, true);
          boomerangPassRef.current = 0;
          activeDeckRef.current = promotedDeck;
          setActiveDeck(promotedDeck);
          setSegIndex(safeIndex + 1);

          if (standby) {
            standby.playbackRate = clamp(nextSeg.speed || 1, 0.25, 4);
            const nextVol = segBaseVol(nextSeg);
            standby.muted = nextVol <= 0;
            standby.volume = nextVol;
            if (!standbyStartedRef.current && standby.readyState >= 1) {
              if (Math.abs(standby.currentTime - nextSeg.startS) > 0.05) {
                standby.currentTime = nextSeg.startS;
              }
            }
            if (standby.paused) {
              void standby.play().catch(() => {});
            }
          }
          standbyStartedRef.current = false;
          return;
        }
        if (loopSequence && segments.length > 0) {
          jumpToSegmentLocal(0, segments[0].startS, true, 0);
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
    nextSeg,
    curOffset,
    safeIndex,
    segments,
    loopSequence,
    totalDuration,
    getDeckEl,
    segBaseVol,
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

  function handleDeckReady(deckIdx: 0 | 1, v: HTMLVideoElement) {
    const pending = pendingSeekRef.current[deckIdx];
    const isAct = deckIdx === activeDeckRef.current;
    const targetSeg = isAct ? curSeg : nextSeg;
    if (targetSeg) {
      const vol = segBaseVol(targetSeg);
      v.muted = vol <= 0;
      v.volume = vol;
      v.playbackRate = clamp(targetSeg.speed || 1, 0.25, 4);
    }
    if (pending !== null) {
      pendingSeekRef.current[deckIdx] = null;
      if (Math.abs(v.currentTime - pending) > 0.02) {
        v.currentTime = pending;
      }
    }
    if (isAct && wantPlayingRef.current && v.paused) {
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
    const seg = segments[targetIdx];
    const off = offsets[targetIdx];
    const elapsedEff = clamp(targetGlobal - off.startGlobal, 0, off.effDur);
    const rawElapsed = elapsedEff * clamp(seg.speed || 1, 0.25, 4);

    let pass: 0 | 1 = 0;
    let localTime = seg.startS + rawElapsed;
    if (seg.direction === "boomerang" && rawElapsed > off.rawDur) {
      pass = 1;
      localTime = seg.startS + (rawElapsed - off.rawDur);
    }

    jumpToSegmentLocal(targetIdx, localTime, wantPlayingRef.current || playing, pass);
  }

  if (!curSeg) return null;

  const playheadPct = totalDuration > 0 ? clamp((globalTime / totalDuration) * 100, 0, 100) : 0;
  const deck0Seg = activeDeck === 0 ? curSeg : nextSeg;
  const deck1Seg = activeDeck === 1 ? curSeg : nextSeg;

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* Dual-Deck Stage */}
      <div className="relative flex aspect-video max-h-[42vh] w-full items-center justify-center overflow-hidden rounded-xl border border-border bg-black">
        <video
          ref={deck0Ref}
          src={deck0Seg?.source.url}
          preload="auto"
          playsInline
          onLoadedMetadata={(e) => handleDeckReady(0, e.currentTarget)}
          onCanPlay={(e) => {
            if (pendingSeekRef.current[0] !== null || (activeDeck === 0 && wantPlayingRef.current && e.currentTarget.paused)) {
              handleDeckReady(0, e.currentTarget);
            }
          }}
          onPlay={() => {
            if (activeDeckRef.current === 0) setPlaying(true);
          }}
          onPause={() => {
            if (activeDeckRef.current === 0 && !wantPlayingRef.current) {
              setPlaying(false);
            }
          }}
          onClick={togglePlay}
          className={clsx(
            "absolute inset-0 h-full w-full cursor-pointer",
            fitMode === "cover" ? "object-cover" : "object-contain"
          )}
        />

        <video
          ref={deck1Ref}
          src={deck1Seg?.source.url}
          preload="auto"
          playsInline
          onLoadedMetadata={(e) => handleDeckReady(1, e.currentTarget)}
          onCanPlay={(e) => {
            if (pendingSeekRef.current[1] !== null || (activeDeck === 1 && wantPlayingRef.current && e.currentTarget.paused)) {
              handleDeckReady(1, e.currentTarget);
            }
          }}
          onPlay={() => {
            if (activeDeckRef.current === 1) setPlaying(true);
          }}
          onPause={() => {
            if (activeDeckRef.current === 1 && !wantPlayingRef.current) {
              setPlaying(false);
            }
          }}
          onClick={togglePlay}
          className={clsx(
            "absolute inset-0 h-full w-full cursor-pointer",
            fitMode === "cover" ? "object-cover" : "object-contain"
          )}
        />

        {/* Active segment overlay badge */}
        <div className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-2 rounded-lg border border-white/15 bg-black/70 px-2.5 py-1 text-[10.5px] text-white backdrop-blur-sm">
          <span className="font-semibold text-accent-hover">
            {format(t.editorSequenceSegmentCounter, safeIndex + 1, segments.length)}
          </span>
          <span className="max-w-[220px] truncate font-mono text-white/85">
            {curSeg.source.filename}
          </span>
          {Math.abs(curSeg.speed - 1) > 0.01 && (
            <span className="rounded bg-accent/40 px-1.5 py-0.5 font-mono text-[9.5px] text-white">
              {curSeg.speed.toFixed(2)}x
            </span>
          )}
        </div>

        {/* Non-blocking notices for browser preview approximations */}
        {(curSeg.direction !== "normal" || (!previewMuted && includeAudio && !curSeg.mute && curSeg.volume > 1.02)) && (
          <div className="pointer-events-none absolute right-3 top-3 z-10 flex flex-col items-end gap-1">
            {curSeg.direction !== "normal" && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-black/75 px-2 py-0.5 text-[10px] text-amber-200 backdrop-blur-sm">
                <AlertTriangle size={11} />
                <span>{t.editorPreviewReverseNotice}</span>
              </div>
            )}
            {!previewMuted && includeAudio && !curSeg.mute && curSeg.volume > 1.02 && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-black/75 px-2 py-0.5 text-[10px] text-sky-200 backdrop-blur-sm">
                <span>
                  {Math.round(curSeg.volume * 100)}% — {t.editorPreviewVolBoostNotice}
                </span>
              </div>
            )}
          </div>
        )}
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
            const pct =
              totalEffSum > 0 ? (offsets[idx].effDur / totalEffSum) * 100 : 100 / segments.length;
            const isCur = idx === safeIndex;
            const hasTr = offsets[idx].transOutDur >= 0.05;
            return (
              <div
                key={seg.id}
                style={{ width: `${pct}%` }}
                className={clsx(
                  "relative flex h-full items-center justify-center border-r border-border/80 px-1 font-mono text-[10px] last:border-r-0",
                  isCur
                    ? "bg-accent/25 text-accent-hover"
                    : idx % 2 === 0
                    ? "bg-panel/70 text-faint"
                    : "bg-bg-elev/70 text-faint"
                )}
              >
                <span className="truncate font-semibold">#{idx + 1}</span>
                {hasTr && (
                  <span
                    title={offsets[idx].transOutType}
                    className="absolute right-0 top-0 bottom-0 flex w-3 items-center justify-center bg-accent/35 text-accent-hover"
                  >
                    <Blend size={8} />
                  </span>
                )}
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
            onClick={() => jumpToSegmentLocal(0, segments[0].startS, playing, 0)}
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
              jumpToSegmentLocal(prevIdx, segments[prevIdx].startS, playing, 0);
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
              jumpToSegmentLocal(nextIdx, segments[nextIdx].startS, playing, 0);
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

          {onSplitSegment && (
            <button
              type="button"
              disabled={!(localTime > curSeg.startS + 0.1 && localTime < curSeg.endS - 0.1)}
              onClick={() => {
                const v = getDeckEl(activeDeckRef.current);
                if (v && !v.paused) {
                  wantPlayingRef.current = false;
                  v.pause();
                }
                const live = clamp(
                  v?.currentTime ?? localTime,
                  curSeg.startS,
                  curSeg.endS
                );
                if (live > curSeg.startS + 0.1 && live < curSeg.endS - 0.1) {
                  onSplitSegment(curSeg.id, Number(live.toFixed(3)));
                }
              }}
              title={t.editorSplitHint}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text disabled:opacity-35"
            >
              <ScissorsLineDashed size={12} />
              <span className="hidden sm:inline">{t.editorSplitAtPlayhead}</span>
            </button>
          )}

          {onCaptureFrame && (
            <FrameCaptureMenu
              busy={capturingFrame}
              canUseInWorkflow={canUseImageInWorkflow}
              onCapture={(action) => {
                const v = getDeckEl(activeDeckRef.current);
                if (v && !v.paused) {
                  wantPlayingRef.current = false;
                  v.pause();
                }
                const live = clamp(
                  v?.currentTime ?? localTime,
                  curSeg.startS,
                  curSeg.endS
                );
                onCaptureFrame(
                  { source: curSeg.source, timeS: Number(live.toFixed(3)) },
                  action
                );
              }}
            />
          )}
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
