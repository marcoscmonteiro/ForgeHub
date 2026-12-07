import clsx from "clsx";
import {
  ArrowLeftRight,
  Gauge,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { SegmentDirection } from "../../api";
import { format, useT } from "../../i18n";
import {
  clamp,
  getSegmentEffectiveDuration,
  MAX_REVERSE_RAW_DURATION_S,
  segmentHasEffects,
  type TimelineSegment,
} from "./types";

interface Props {
  segment: TimelineSegment;
  segmentIndex: number;
  onBeginBatch: () => void;
  onUpdate: (
    segId: string,
    patch: Partial<Pick<TimelineSegment, "speed" | "direction" | "volume" | "mute" | "fadeInS" | "fadeOutS">>,
    opts?: { recordUndo?: boolean }
  ) => void;
  onClose: () => void;
}

const INSPECTOR_SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const FADE_PRESETS = [0, 0.3, 0.5, 1.0] as const;

export default function SegmentEffectsPanel({
  segment,
  segmentIndex,
  onBeginBatch,
  onUpdate,
  onClose,
}: Props) {
  const t = useT();
  const rawDur = Math.max(0.05, segment.endS - segment.startS);
  const effDur = getSegmentEffectiveDuration(segment);
  const reverseBlocked = rawDur > MAX_REVERSE_RAW_DURATION_S;
  const maxFade = Math.max(0.1, Number((effDur * 0.5).toFixed(2)));
  const hasAny = segmentHasEffects(segment);

  const directions: Array<{ id: SegmentDirection; label: string }> = [
    { id: "normal", label: t.editorDirNormal },
    { id: "reverse", label: t.editorDirReverse },
    { id: "boomerang", label: t.editorDirBoomerang },
  ];

  return (
    <div className="border-t border-border bg-panel/75 px-4 py-3">
      {/* Header */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <SlidersHorizontal size={13} className="shrink-0 text-accent" />
          <span className="text-[11.5px] font-semibold text-text">
            {format(t.editorSegmentEffectsTitle, segmentIndex + 1)}
          </span>
          <span className="max-w-[200px] truncate font-mono text-[10.5px] text-muted">
            {segment.source.filename}
          </span>
          <span className="rounded border border-border bg-bg-elev px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-accent-hover">
            {Math.abs(effDur - rawDur) > 0.02
              ? `${rawDur.toFixed(2)}s → ${effDur.toFixed(2)}s`
              : `${effDur.toFixed(2)}s`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {hasAny && (
            <button
              type="button"
              onClick={() =>
                onUpdate(
                  segment.id,
                  { speed: 1, direction: "normal", volume: 1, fadeInS: 0, fadeOutS: 0 },
                  { recordUndo: true }
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-border bg-bg-elev px-2 py-1 text-[10.5px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text"
            >
              <RotateCcw size={11} />
              {t.editorResetEffects}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title={t.close}
            className="rounded-md border border-border bg-bg-elev p-1 text-muted transition-colors hover:text-text"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {/* Controls Grid */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {/* Speed */}
        <div className="rounded-xl border border-border bg-bg-elev/70 p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
            <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-[0.06em] text-muted">
              <Gauge size={11} className="text-accent" />
              {t.editorSpeedLabel}
            </span>
            <button
              type="button"
              onClick={() => onUpdate(segment.id, { speed: 1 }, { recordUndo: true })}
              title="1.00x"
              className="rounded border border-border bg-panel px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-accent-hover hover:border-accent/50"
            >
              {segment.speed.toFixed(2)}x
            </button>
          </div>
          <div className="mb-2 flex flex-wrap gap-1">
            {INSPECTOR_SPEED_PRESETS.map((spd) => {
              const active = Math.abs(segment.speed - spd) < 0.01;
              return (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onUpdate(segment.id, { speed: spd }, { recordUndo: true })}
                  className={clsx(
                    "rounded-md border px-1.5 py-0.5 font-mono text-[10px] transition-colors",
                    active
                      ? "border-accent bg-accent/25 text-accent-hover"
                      : "border-border bg-panel text-muted hover:text-text"
                  )}
                >
                  {spd}x
                </button>
              );
            })}
          </div>
          <input
            type="range"
            min={0.25}
            max={4}
            step={0.05}
            value={segment.speed}
            onPointerDown={onBeginBatch}
            onChange={(e) =>
              onUpdate(
                segment.id,
                { speed: clamp(Number(e.target.value), 0.25, 4) },
                { recordUndo: false }
              )
            }
            className="h-1.5 w-full cursor-pointer accent-[var(--color-accent)]"
          />
        </div>

        {/* Direction */}
        <div className="rounded-xl border border-border bg-bg-elev/70 p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
            <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-[0.06em] text-muted">
              <ArrowLeftRight size={11} className="text-accent" />
              {t.editorDirectionLabel}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {directions.map((d) => {
              const disabled = reverseBlocked && d.id !== "normal";
              const active = segment.direction === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onUpdate(segment.id, { direction: d.id }, { recordUndo: true })}
                  className={clsx(
                    "rounded-lg border px-2 py-1.5 text-[10.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                    active
                      ? "border-accent bg-accent/25 text-accent-hover"
                      : "border-border bg-panel text-muted hover:text-text"
                  )}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
          {reverseBlocked && (
            <div className="mt-1.5 text-[10px] text-amber-300">
              {format(t.editorReverseLimitHint, MAX_REVERSE_RAW_DURATION_S)}
            </div>
          )}
        </div>

        {/* Volume */}
        <div className="rounded-xl border border-border bg-bg-elev/70 p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
            <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-[0.06em] text-muted">
              {segment.mute ? (
                <VolumeX size={11} className="text-amber-300" />
              ) : (
                <Volume2 size={11} className="text-accent" />
              )}
              {t.editorVolumeLabel}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onUpdate(segment.id, { mute: !segment.mute }, { recordUndo: true })
                }
                title={t.editorMuteSegment}
                className={clsx(
                  "rounded border px-1.5 py-0.5 text-[10px] transition-colors",
                  segment.mute
                    ? "border-amber-400/60 bg-amber-400/15 text-amber-300"
                    : "border-border bg-panel text-muted hover:text-text"
                )}
              >
                {segment.mute ? <VolumeX size={10} /> : <Volume2 size={10} />}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdate(segment.id, { volume: 1, mute: false }, { recordUndo: true })
                }
                title="100%"
                className="rounded border border-border bg-panel px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-accent-hover hover:border-accent/50"
              >
                {Math.round(segment.volume * 100)}%
              </button>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={2}
            step={0.05}
            disabled={segment.mute}
            value={segment.volume}
            onPointerDown={onBeginBatch}
            onChange={(e) =>
              onUpdate(
                segment.id,
                { volume: clamp(Number(e.target.value), 0, 2) },
                { recordUndo: false }
              )
            }
            className="mt-2 h-1.5 w-full cursor-pointer accent-[var(--color-accent)] disabled:opacity-40"
          />
          <div className="mt-1 flex justify-between font-mono text-[9.5px] text-faint">
            <span>0%</span>
            <span>100%</span>
            <span>200%</span>
          </div>
        </div>

        {/* Fade In / Out */}
        <div className="rounded-xl border border-border bg-bg-elev/70 p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
            <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-[0.06em] text-muted">
              <Sparkles size={11} className="text-accent" />
              {t.editorFadeInLabel} / {t.editorFadeOutLabel}
            </span>
            <span className="font-mono text-[9.5px] text-faint">max {maxFade.toFixed(2)}s</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1 flex items-center justify-between text-[10px] text-muted">
                <span>{t.editorFadeInLabel}</span>
                <span className="font-mono text-text">{Math.min(segment.fadeInS, maxFade).toFixed(1)}s</span>
              </div>
              <div className="mb-1 flex flex-wrap gap-0.5">
                {FADE_PRESETS.map((val) => {
                  const clampedVal = clamp(val, 0, maxFade);
                  const active = Math.abs(segment.fadeInS - clampedVal) < 0.05;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={val > 0 && maxFade < 0.1}
                      onClick={() =>
                        onUpdate(segment.id, { fadeInS: clampedVal }, { recordUndo: true })
                      }
                      className={clsx(
                        "rounded border px-1 py-0.5 font-mono text-[9.5px] disabled:opacity-35",
                        active
                          ? "border-accent bg-accent/25 text-accent-hover"
                          : "border-border bg-panel text-muted hover:text-text"
                      )}
                    >
                      {val}s
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                min={0}
                max={Math.min(5, maxFade)}
                step={0.1}
                value={Math.min(segment.fadeInS, maxFade)}
                onPointerDown={onBeginBatch}
                onChange={(e) =>
                  onUpdate(
                    segment.id,
                    { fadeInS: clamp(Number(e.target.value), 0, maxFade) },
                    { recordUndo: false }
                  )
                }
                className="h-1 w-full cursor-pointer accent-[var(--color-accent)]"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[10px] text-muted">
                <span>{t.editorFadeOutLabel}</span>
                <span className="font-mono text-text">{Math.min(segment.fadeOutS, maxFade).toFixed(1)}s</span>
              </div>
              <div className="mb-1 flex flex-wrap gap-0.5">
                {FADE_PRESETS.map((val) => {
                  const clampedVal = clamp(val, 0, maxFade);
                  const active = Math.abs(segment.fadeOutS - clampedVal) < 0.05;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={val > 0 && maxFade < 0.1}
                      onClick={() =>
                        onUpdate(segment.id, { fadeOutS: clampedVal }, { recordUndo: true })
                      }
                      className={clsx(
                        "rounded border px-1 py-0.5 font-mono text-[9.5px] disabled:opacity-35",
                        active
                          ? "border-accent bg-accent/25 text-accent-hover"
                          : "border-border bg-panel text-muted hover:text-text"
                      )}
                    >
                      {val}s
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                min={0}
                max={Math.min(5, maxFade)}
                step={0.1}
                value={Math.min(segment.fadeOutS, maxFade)}
                onPointerDown={onBeginBatch}
                onChange={(e) =>
                  onUpdate(
                    segment.id,
                    { fadeOutS: clamp(Number(e.target.value), 0, maxFade) },
                    { recordUndo: false }
                  )
                }
                className="h-1 w-full cursor-pointer accent-[var(--color-accent)]"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
