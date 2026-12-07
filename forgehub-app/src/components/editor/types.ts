import type {
  EditorExportSettingsPayload,
  EditorProjectPayload,
  OutputFile,
  SegmentDirection,
  TransitionType,
  VideoProbeItem,
} from "../../api";

export interface SegmentTransition {
  type: TransitionType;
  durationS: number;
}

export interface TimelineSegment {
  id: string;
  sourceKey: string;
  source: OutputFile;
  startS: number;
  endS: number;
  mute: boolean;
  speed: number;
  direction: SegmentDirection;
  volume: number;
  fadeInS: number;
  fadeOutS: number;
  transitionOut: SegmentTransition;
}

export interface TrimDraft {
  inS: number;
  outS: number;
  mute: boolean;
}

export type EditorProbeMap = Record<string, VideoProbeItem>;

export type EditorExportSettings = EditorExportSettingsPayload;

export const MIN_TRIM_GAP_S = 0.05;
export const MIN_TRANSITION_S = 0.05;
export const MAX_REVERSE_RAW_DURATION_S = 30;
export const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4] as const;
export const TRANSITION_TYPES: TransitionType[] = [
  "none",
  "fade",
  "fadeblack",
  "wipeleft",
  "wiperight",
  "slideleft",
  "dissolve",
];

export function createDefaultSegmentEffects(): Pick<
  TimelineSegment,
  "speed" | "direction" | "volume" | "fadeInS" | "fadeOutS" | "transitionOut"
> {
  return {
    speed: 1,
    direction: "normal",
    volume: 1,
    fadeInS: 0,
    fadeOutS: 0,
    transitionOut: { type: "none", durationS: 0.5 },
  };
}

export function segmentHasEffects(seg: TimelineSegment): boolean {
  return (
    Math.abs(seg.speed - 1) > 0.001 ||
    seg.direction !== "normal" ||
    Math.abs(seg.volume - 1) > 0.001 ||
    seg.fadeInS > 0.01 ||
    seg.fadeOutS > 0.01
  );
}

export function getSegmentEffectiveDuration(
  seg: Pick<TimelineSegment, "startS" | "endS" | "speed" | "direction">
): number {
  const raw = Math.max(MIN_TRIM_GAP_S, seg.endS - seg.startS);
  const spd = clamp(seg.speed || 1, 0.25, 4);
  const mult = seg.direction === "boomerang" ? 2 : 1;
  return Math.max(MIN_TRIM_GAP_S, (raw * mult) / spd);
}

export function getClampedTransitionOut(
  left: TimelineSegment,
  right: TimelineSegment | undefined
): SegmentTransition {
  if (!right || !left.transitionOut || left.transitionOut.type === "none") {
    return { type: "none", durationS: 0 };
  }
  const req = left.transitionOut.durationS;
  if (!Number.isFinite(req) || req < MIN_TRANSITION_S) {
    return { type: "none", durationS: 0 };
  }
  const leftEff = getSegmentEffectiveDuration(left);
  const rightEff = getSegmentEffectiveDuration(right);
  const clamped = Math.min(req, leftEff * 0.45, rightEff * 0.45);
  if (clamped < MIN_TRANSITION_S) {
    return { type: "none", durationS: 0 };
  }
  return { type: left.transitionOut.type, durationS: Number(clamped.toFixed(4)) };
}

export interface SequenceTimelineOffset {
  rawDur: number;
  effDur: number;
  startGlobal: number;
  endGlobal: number;
  transOutType: TransitionType;
  transOutDur: number;
}

export function computeSequenceTimeline(segments: TimelineSegment[]): {
  offsets: SequenceTimelineOffset[];
  totalDuration: number;
} {
  let cursor = 0;
  const offsets: SequenceTimelineOffset[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const next = segments[i + 1];
    const rawDur = Math.max(MIN_TRIM_GAP_S, seg.endS - seg.startS);
    const effDur = getSegmentEffectiveDuration(seg);
    const tr = getClampedTransitionOut(seg, next);
    const startGlobal = cursor;
    const endGlobal = startGlobal + effDur;
    offsets.push({
      rawDur,
      effDur,
      startGlobal,
      endGlobal,
      transOutType: tr.type,
      transOutDur: tr.durationS,
    });
    cursor = endGlobal - tr.durationS;
  }
  const totalDuration = offsets.length > 0 ? Math.max(MIN_TRIM_GAP_S, offsets[offsets.length - 1].endGlobal) : 0;
  return { offsets, totalDuration };
}

export function makeSegmentId(): string {
  return `seg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultExportSettings(): EditorExportSettings {
  return {
    output_filename: defaultEditedFilename(),
    save_to_outputs: true,
    subfolder: "edited",
    mode: "reencode",
    format: "mp4",
    quality: "balanced",
    resolution: "auto",
    fit_mode: "contain",
    include_audio: true,
  };
}

export function buildEditorProjectPayload(opts: {
  projectName?: string;
  sources: OutputFile[];
  activeKey: string | null;
  trimDrafts: Record<string, TrimDraft>;
  segments: TimelineSegment[];
  exportSettings: EditorExportSettings;
}): EditorProjectPayload {
  const activeSource = opts.activeKey
    ? opts.sources.find((s) => clipKey(s) === opts.activeKey) ?? opts.sources[0] ?? null
    : opts.sources[0] ?? null;

  const trimMap: EditorProjectPayload["trim_drafts"] = {};
  for (const [k, d] of Object.entries(opts.trimDrafts)) {
    trimMap[k] = {
      in_s: Number(d.inS.toFixed(3)),
      out_s: Number(d.outS.toFixed(3)),
      mute: Boolean(d.mute),
    };
  }

  return {
    app: "forgehub",
    type: "video_editor_project",
    schema_version: 1,
    project_name: (opts.projectName || opts.exportSettings.output_filename || "").trim(),
    saved_at: new Date().toISOString(),
    active_source: activeSource
      ? { filename: activeSource.filename, subfolder: activeSource.subfolder || "" }
      : null,
    sources: opts.sources.map((s) => ({
      filename: s.filename,
      subfolder: s.subfolder || "",
    })),
    trim_drafts: trimMap,
    segments: opts.segments.map((seg) => ({
      filename: seg.source.filename,
      subfolder: seg.source.subfolder || "",
      start_s: Number(seg.startS.toFixed(3)),
      end_s: Number(seg.endS.toFixed(3)),
      mute: Boolean(seg.mute),
      speed: Number((seg.speed || 1).toFixed(3)),
      direction: seg.direction || "normal",
      volume: Number((seg.volume ?? 1).toFixed(3)),
      fade_in_s: Number((seg.fadeInS || 0).toFixed(3)),
      fade_out_s: Number((seg.fadeOutS || 0).toFixed(3)),
      transition_out: seg.transitionOut
        ? {
            type: seg.transitionOut.type,
            duration_s: Number(seg.transitionOut.durationS.toFixed(3)),
          }
        : { type: "none", duration_s: 0.5 },
    })),
    export_settings: { ...opts.exportSettings },
  };
}

export function clipKey(o: Pick<OutputFile, "subfolder" | "filename">): string {
  return `${o.subfolder || ""}/${o.filename}`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const secStr = secs.toFixed(2).padStart(5, "0");
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${secStr}`;
  }
  return `${String(mins).padStart(2, "0")}:${secStr}`;
}

export function parseTimecode(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) return null;
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  const parts = cleaned.split(":");
  if (parts.length < 2 || parts.length > 3) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    return nums[0] * 60 + nums[1];
  }
  return nums[0] * 3600 + nums[1] * 60 + nums[2];
}

export function defaultEditedFilename(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `edited_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(
    d.getHours()
  )}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
