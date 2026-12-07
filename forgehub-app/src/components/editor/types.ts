import type {
  EditorExportSettingsPayload,
  EditorProjectPayload,
  OutputFile,
  VideoProbeItem,
} from "../../api";

export interface TimelineSegment {
  id: string;
  sourceKey: string;
  source: OutputFile;
  startS: number;
  endS: number;
  mute: boolean;
}

export interface TrimDraft {
  inS: number;
  outS: number;
  mute: boolean;
}

export type EditorProbeMap = Record<string, VideoProbeItem>;

export type EditorExportSettings = EditorExportSettingsPayload;

export const MIN_TRIM_GAP_S = 0.05;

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
