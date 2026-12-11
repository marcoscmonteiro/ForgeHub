import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, EyeOff, Film, History, ImagePlus, Music, RotateCcw, Search, Sparkles, X, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { EnhancerEngine, ForgeHubClient, JobRecord, WorkflowParam } from "../api";
import { effectiveRole, firstWithRole, hasRole, primaryPromptKey } from "../paramRoles";
import { Card, Label, Select, TextArea, TextInput, Toggle } from "./ui";
import OutputThumb from "./OutputThumb";
import WildcardTextArea from "./WildcardTextArea";
import { Translations, useT } from "../i18n";

const SEC_TITLES: Record<string, keyof Translations> = {
  "Prompt": "secPrompt",
  "Enhancer (QwenVL)": "secEnhancer",
  "Generation": "secGeneration",
  "Post-processing": "secPost",
  "Parameters": "secParameters",
};

// Aspect-ratio → size presets for the `image_size` param (Pixaroma-style picker).
const SIZE_PRESETS: Record<string, string[]> = {
  "16:9": ["1344x768", "1536x864", "1920x1088", "2048x1152"],
  "4:3": ["1152x864", "1440x1088", "2048x1536"],
  "1:1": ["1024x1024", "1152x1152", "1344x1344", "2048x2048"],
  "3:4": ["864x1152", "1088x1440", "1536x2048"],
  "9:16": ["768x1344", "864x1536", "1088x1920", "1152x2048"],
  "2:3": ["768x1152", "832x1248", "1344x2016"],
  "3:2": ["1152x768", "1248x832", "2016x1344"],
  "21:9": ["1536x640", "2016x864", "2528x1088"],
};

// MiniMax resolution node: [w, h, tier] per aspect ratio (ComfyUI-PerfectVideoResolution).
// Tiers above Native are upscaler territory — H3's trained envelope ends at the
// Native budget, so the picker offers only what the model renders well directly.
const VIDEO_PRESETS: Record<string, [number, number, string][]> = {
  "1:1": [[512,512,"Fast Draft"],[640,640,"Preview"],[768,768,"High Detail"],[1024,1024,"Native"]],
  "3:4": [[448,576,"Fast Draft"],[576,736,"Preview"],[672,896,"High Detail"],[864,1184,"Native"]],
  "4:3": [[576,448,"Fast Draft"],[736,576,"Preview"],[896,672,"High Detail"],[1184,864,"Native"]],
  "9:16": [[384,672,"Fast Draft"],[480,864,"Preview"],[576,1024,"High Detail"],[768,1344,"Native"]],
  "16:9": [[672,384,"Fast Draft"],[864,480,"Preview"],[1024,576,"High Detail"],[1344,768,"Native"]],
  "21:9": [[768,320,"Fast Draft"],[992,416,"Preview"],[1184,512,"High Detail"],[1536,672,"Native"]],
};

const videoLabel = (row: [number, number, string]) => `${row[2]} — ${row[0]}×${row[1]}`;
const videoTier = (v: string) =>
  (VIDEO_PRESETS["1:1"].map((r) => r[2]).find((t) => v.includes(t)) || "Native");

function ratioOf(size: string): string | null {
  for (const [ratio, sizes] of Object.entries(SIZE_PRESETS)) {
    if (sizes.includes(size)) return ratio;
  }
  return null;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a)) || 1;
  let y = Math.abs(Math.round(b)) || 1;
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function SizePicker({ value, onChange, options }: { value: string; onChange: (v: string) => void; options?: string[] }) {
  const opts = options ?? [];
  const autoOpt = opts.find((o) => /^auto/i.test(o.trim()));
  const tagged = opts.filter((o) => /^\d+x\d+\s*\(/.test(o));
  const ratioOnly =
    tagged.length === 0
      ? opts
          .map((o) => {
            if (/^auto/i.test(o.trim())) return null;
            const m = o.match(/(\d+)\s*:\s*(\d+)/);
            if (!m) return null;
            const label = `${m[1]}:${m[2]}`;
            const sub = o.match(/\(([^)]+)\)/)?.[1]?.trim() ?? "";
            return { raw: o, label, rw: Number(m[1]), rh: Number(m[2]), sub };
          })
          .filter((x): x is { raw: string; label: string; rw: number; rh: number; sub: string } => x !== null)
      : [];

  const isRatioOnly = ratioOnly.length > 0;
  const isAuto = !!autoOpt && value.trim().toLowerCase().startsWith("auto");

  if (isRatioOnly) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {autoOpt && (
          <button
            type="button"
            onClick={() => onChange(autoOpt)}
            className={`flex w-16 flex-col items-center gap-1 rounded-lg border px-1 py-2 transition-all duration-150 ${
              isAuto
                ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_12px_rgb(124_92_255/0.15)]"
                : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
            }`}
          >
            <Sparkles size={14} className="text-current" />
            <span className="text-[10px] font-semibold">Auto</span>
          </button>
        )}
        {ratioOnly.map((item) => {
          const sel = item.raw === value;
          const rw = Math.max(1, item.rw);
          const rh = Math.max(1, item.rh);
          return (
            <button
              key={item.raw}
              type="button"
              title={item.raw}
              onClick={() => onChange(item.raw)}
              className={`flex min-w-[64px] flex-col items-center gap-1 rounded-lg border px-1.5 py-2 transition-all duration-150 ${
                sel
                  ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_12px_rgb(124_92_255/0.15)]"
                  : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
              }`}
            >
              <span
                className="rounded-sm border border-current"
                style={{
                  width: Math.min(24, Math.max(8, 10 + (rw / rh) * 10)),
                  height: Math.min(24, Math.max(8, 10 + (rh / rw) * 10)),
                }}
              />
              <span className="text-[10px] font-semibold">{item.label}</span>
              {item.sub && (
                <span className="max-w-[74px] truncate text-[8.5px] opacity-75">{item.sub}</span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  const useTagged = tagged.length > 0;
  const plainSizes = !useTagged ? opts.filter((o) => /^\d+x\d+$/.test(o.trim())) : [];
  const usePlainCustom = !useTagged && plainSizes.length > 0;
  const groups: Record<string, string[]> = {};
  if (useTagged) {
    for (const o of tagged) {
      const m = o.match(/^(\d+)x(\d+)\s*\((.+)\)\s*$/);
      if (m) (groups[m[3]] ??= []).push(o);
    }
  } else if (usePlainCustom) {
    for (const o of plainSizes) {
      const [w, h] = o.trim().split("x").map(Number);
      const r = ratioOf(o) ?? `${w / gcd(w, h)}:${h / gcd(w, h)}`;
      (groups[r] ??= []).push(o);
    }
  }
  const presets = useTagged || usePlainCustom ? groups : SIZE_PRESETS;
  const active = isAuto
    ? "__auto__"
    : useTagged
      ? (tagged.find((o) => o === value)?.match(/\((.+)\)/)?.[1] ?? Object.keys(groups)[0])
      : usePlainCustom
        ? (Object.keys(groups).find((r) => groups[r].includes(value)) ?? Object.keys(groups)[0])
        : (ratioOf(value) ?? "1:1");
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {autoOpt && (
          <button
            type="button"
            onClick={() => onChange(autoOpt)}
            className={`flex w-16 flex-col items-center gap-1 rounded-lg border px-1 py-2 transition-all duration-150 ${
              isAuto
                ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_12px_rgb(124_92_255/0.15)]"
                : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
            }`}
          >
            <Sparkles size={14} className="text-current" />
            <span className="text-[10px] font-semibold">Auto</span>
          </button>
        )}
        {Object.keys(presets).map((ratio) => {
          const [rw, rh] = ratio.split(":").map(Number);
          const sel = ratio === active;
          return (
            <button
              key={ratio}
              type="button"
              onClick={() => onChange(presets[ratio][0])}
              className={`flex w-16 flex-col items-center gap-1 rounded-lg border px-1 py-2 transition-all duration-150 ${
                sel
                  ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_12px_rgb(124_92_255/0.15)]"
                  : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
              }`}
            >
              <span
                className="rounded-sm border border-current"
                style={{
                  width: Math.min(22, Math.max(8, 10 + ((rw || 1) / (rh || 1)) * 10)),
                  height: Math.min(22, Math.max(8, 10 + ((rh || 1) / (rw || 1)) * 10)),
                }}
              />
              <span className="text-[10px] font-semibold">{ratio}</span>
            </button>
          );
        })}
      </div>
      {!isAuto && presets[active] && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {presets[active].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChange(s)}
              className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-all duration-150 ${
                s === value
                  ? "border-accent/60 bg-accent/10 text-accent"
                  : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
              }`}
            >
              {s.replace("x", "×")}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = "Filter options…",
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  const filtered = query.trim()
    ? options.filter((o) => o.toLowerCase().includes(query.trim().toLowerCase()))
    : options;
  const visible = filtered.slice(0, 150);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-bg-elev px-3 py-2 text-left text-[13px] text-text transition-all hover:border-border-strong focus:border-accent/70"
      >
        <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
          {value || options[0] || "—"}
        </span>
        <span className="shrink-0 rounded bg-panel px-1.5 py-0.5 text-[10px] text-faint">
          {options.length}
        </span>
        <ChevronDown size={13} className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-border-strong bg-panel shadow-[var(--shadow-pop)]">
          <div className="flex items-center gap-2 border-b border-border bg-bg-elev px-2.5 py-2">
            <Search size={13} className="shrink-0 text-faint" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
              }}
              placeholder={placeholder}
              className="w-full bg-transparent text-[12px] text-text outline-none placeholder:text-faint"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} className="text-faint hover:text-text">
                <X size={12} />
              </button>
            )}
          </div>
          <div className="max-h-60 overflow-y-auto p-1">
            {visible.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => {
                  onChange(o);
                  setOpen(false);
                  setQuery("");
                }}
                className={`block w-full truncate rounded-lg px-2.5 py-1.5 text-left font-mono text-[11.5px] transition-colors ${
                  o === value
                    ? "bg-accent/15 font-semibold text-accent-hover"
                    : "text-text hover:bg-panel-hover"
                }`}
                title={o}
              >
                {o}
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="px-3 py-4 text-center text-[11px] text-faint">No matches</div>
            )}
            {filtered.length > visible.length && (
              <div className="px-2.5 py-1.5 text-center text-[10px] text-faint">
                Showing {visible.length} of {filtered.length} — type to filter
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ChipsPicker({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={`rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-all duration-150 ${
            o === value
              ? "border-accent/60 bg-accent/15 text-accent shadow-[0_0_10px_rgb(124_92_255/0.15)]"
              : "border-border bg-bg-elev text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
          }`}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

// Param keys grouped into sections — everything else falls to "Parameters".
const SECTIONS: Array<{ title: string; keys: string[] }> = [
  { title: "Prompt", keys: ["prompt", "style", "images", "video", "global_prompt", "subject_description"] },
  { title: "Enhancer (QwenVL)", keys: ["enhance", "vl_preset", "camera_tag"] },
  { title: "Generation", keys: ["seconds", "config", "seed"] },
  { title: "Post-processing", keys: ["upscale", "upscale_model", "upscale_target", "rife"] },
];

const BINARY_PAIRS: Array<[string, string]> = [
  ["on", "off"],
  ["enable", "disable"],
  ["true", "false"],
];

const binarySelectPair = (p: WorkflowParam): [string, string] | null => {
  const opts = p.options ?? [];
  if (opts.length !== 2) return null;
  const lower = new Set(opts.map((o) => o.trim().toLowerCase()));
  for (const [a, b] of BINARY_PAIRS) {
    if (lower.has(a) && lower.has(b)) {
      const onOpt = opts.find((o) => o.trim().toLowerCase() === a) ?? a;
      const offOpt = opts.find((o) => o.trim().toLowerCase() === b) ?? b;
      return [onOpt, offOpt];
    }
  }
  return null;
};

const resolveDisplayWidget = (p: WorkflowParam): string | undefined => {
  if (p.widget && p.widget !== "auto") return p.widget;
  // Legacy (v1) key shortcut; v2 metas pick the control through `widget`.
  if (!p.role && p.key === "image_size") return "aspect_ratio";
  if (effectiveRole(p) === "primary_prompt") return "wildcard_textarea";
  if (p.type === "select" && (p.options?.length ?? 0) > 50) return "searchable_select";
  return undefined;
};

// Anything rendered as a switch — binary selects and bools — pairs two per row.
const isToggle = (p: WorkflowParam) => {
  const w = resolveDisplayWidget(p);
  if (w === "toggle") return true;
  if (w && w !== "auto") return false;
  return p.type === "bool" || binarySelectPair(p) !== null;
};

// Numeric and plain-select params pack two per row; everything else gets a full row.
const isCompact = (p: WorkflowParam) => {
  const w = resolveDisplayWidget(p);
  if (w === "aspect_ratio" || w === "size_picker" || w === "chips" || w === "textarea" || w === "wildcard_textarea") {
    return false;
  }
  if (w === "searchable_select" || w === "select" || w === "input") {
    return true;
  }
  return p.type === "int" || p.type === "float" || p.type === "select";
};

interface Props {
  client: ForgeHubClient;
  workflowId?: string;
  parameters: WorkflowParam[];
  values: Record<string, unknown>;
  setValue: (key: string, value: unknown) => void;
  imageSlots: Record<string, string[]>;
  setImageSlots: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  onError: (msg: string) => void;
  // ShowText trace of the last finished job ("Wildcards expanded", "Final prompt").
  jobTexts?: Record<string, string>;
  mediaHidden?: boolean;
  onImportJob?: (job: JobRecord) => void;
  onOpenHistory?: () => void;
  dataDirVersion?: number;
  wildcardsVersion?: number;
  chatEnabled?: boolean;
  defaultEnhancerEngine?: EnhancerEngine;
  onOpenLlmSettings?: () => void;
  onOpenWildcards?: (prefix?: string) => void;
  onSaveSelectionAsWildcard?: (selectedText: string, prefix?: string) => void;
}

export default function RecipeForm({
  client,
  workflowId = "",
  parameters,
  values,
  setValue,
  imageSlots,
  setImageSlots,
  onError,
  jobTexts = {},
  mediaHidden = false,
  onImportJob,
  onOpenHistory,
  dataDirVersion = 0,
  wildcardsVersion = 0,
  chatEnabled = false,
  defaultEnhancerEngine = "qwenvl",
  onOpenLlmSettings,
  onOpenWildcards,
  onSaveSelectionAsWildcard,
}: Props) {
  const t = useT();
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<JobRecord[] | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [enhancingPreview, setEnhancingPreview] = useState(false);

  useEffect(() => {
    setHistoryOpen(false);
    setHistory(null);
  }, [dataDirVersion]);

  const toggleHistory = async () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next) {
      setHistory(null);
      try {
        const res = await client.listJobs({ status: "history", limit: 25 });
        setHistory(res.jobs);
      } catch {
        setHistory([]);
      }
    }
  };

  // Video resolution fields ("*:aspect_ratio" + "*:resolution") stay in sync:
  // changing the ratio rewrites the label with the same tier at the new size.
  const aspectKey = parameters.find((p) => p.key.endsWith(":aspect_ratio"))?.key;
  const resParam = parameters.find((p) => p.key.endsWith(":resolution"));
  const resKey = resParam?.key;
  const aspect = aspectKey ? String(values[aspectKey] ?? "") : "";
  const isVideoPresetRes =
    !!resKey &&
    (!(resParam?.options?.length) ||
      resParam.options.some((o) => ["Fast Draft", "Preview", "High Detail", "Native"].some((tier) => o.includes(tier))));
  const resRows = aspectKey && resKey && isVideoPresetRes ? VIDEO_PRESETS[aspect] : undefined;

  useEffect(() => {
    if (!resRows || !resKey) return;
    const label = videoLabel(resRows.find((r) => r[2] === videoTier(String(values[resKey] ?? ""))) ?? resRows[3]);
    if (values[resKey] !== label) setValue(resKey, label);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspect]);

  const upload = async (param: WorkflowParam, file: File) => {
    try {
      const res = await client.uploadImage(file);
      const max = param.max ?? 1;
      setImageSlots((prev) => ({
        ...prev,
        [param.key]: [...(prev[param.key] ?? []), res.filename].slice(-max),
      }));
    } catch (e) {
      onError(String(e));
    }
  };

  const uploadMedia = async (param: WorkflowParam, file: File) => {
    try {
      const res = await client.uploadImage(file);
      setValue(param.key, res.filename);
    } catch (e) {
      onError(String(e));
    }
  };

  const dropProps = (key: string, accept: (f: File) => boolean, onFiles: (files: File[]) => void) => ({
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes("Files")) {
        e.preventDefault();
        setDragKey(key);
      }
    },
    onDragLeave: () => setDragKey((k) => (k === key ? null : k)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDragKey(null);
      const files = [...e.dataTransfer.files].filter(accept);
      if (files.length) onFiles(files);
    },
  });
  const dropActive = (key: string) => dragKey === key;
  const dropRing = (key: string) =>
    dropActive(key) ? "ring-2 ring-accent/60 bg-accent/5" : "";

  const renderField = (p: WorkflowParam) => {
    const v = values[p.key];
    if (p.type === "images") {
      const files = imageSlots[p.key] ?? [];
      const max = p.max ?? 1;
      return (
        <div
          className={`flex flex-wrap gap-2 rounded-lg p-1 transition-all duration-150 ${dropRing(p.key)}`}
          {...dropProps(p.key, (f) => f.type.startsWith("image/"), (dropped) => {
            for (const f of dropped) upload(p, f);
          })}
        >
          {files.map((f, i) => (
            <div key={i} className="group relative">
              {mediaHidden ? (
                <div
                  title={f}
                  aria-label={f}
                  className="flex h-36 w-36 flex-col items-center justify-center gap-1.5 rounded-lg border border-border bg-bg-elev/60 px-2.5 text-center text-muted shadow-[var(--shadow-panel)]"
                >
                  <EyeOff size={18} className="text-faint" />
                  <span className="w-full truncate font-mono text-[10px] text-faint">{f}</span>
                </div>
              ) : (
                <img
                  src={client.abs(`/outputs/${f}?type=input`)}
                  alt={f}
                  title={f}
                  className="h-36 w-auto max-w-60 rounded-lg border border-border object-cover shadow-[var(--shadow-panel)]"
                />
              )}
              <button
                onClick={() => setImageSlots((prev) => ({ ...prev, [p.key]: files.filter((_, j) => j !== i) }))}
                className="absolute -right-1.5 -top-1.5 rounded-full bg-danger p-0.5 text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100"
              >
                <X size={10} />
              </button>
            </div>
          ))}
          {files.length < max && (
            <>
              <input
                ref={(el) => { fileRefs.current[p.key] = el; }}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) upload(p, f);
                  e.target.value = "";
                }}
              />
              <button
                onClick={() => fileRefs.current[p.key]?.click()}
                className="flex h-36 w-36 items-center justify-center rounded-lg border border-dashed border-border-strong bg-bg-elev/50 text-muted transition-all duration-150 hover:border-accent/60 hover:bg-accent/5 hover:text-accent hover:shadow-[0_0_12px_rgb(124_92_255/0.12)]"
              >
                <ImagePlus size={24} />
              </button>
            </>
          )}
        </div>
      );
    }
    const dw = resolveDisplayWidget(p);
    if (p.type === "bool" || dw === "toggle") {
      const pair = binarySelectPair(p);
      if (pair) {
        return (
          <Toggle
            checked={String(v ?? "") === pair[0]}
            onChange={(nv) => setValue(p.key, nv ? pair[0] : pair[1])}
          />
        );
      }
      return <Toggle checked={v !== false} onChange={(nv) => setValue(p.key, nv)} />;
    }
    if (dw === "aspect_ratio" || dw === "size_picker") {
      return <SizePicker value={String(v ?? "")} options={p.options} onChange={(nv) => setValue(p.key, nv)} />;
    }
    if (dw === "chips" && p.options?.length) {
      return <ChipsPicker value={String(v ?? "")} options={p.options} onChange={(nv) => setValue(p.key, nv)} />;
    }
    if (dw === "searchable_select" && p.options?.length) {
      return (
        <SearchableSelect
          value={String(v ?? "")}
          options={p.options}
          onChange={(nv) => setValue(p.key, nv)}
          placeholder={t.studioSearchOptionsPlaceholder}
        />
      );
    }
    if (p.key.endsWith(":resolution") && resRows) {
      const opts = resRows.map(videoLabel);
      const current = opts.find((o) => o.startsWith(videoTier(String(v ?? ""))));
      return (
        <Select value={current ?? String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)}>
          {opts.map((o) => <option key={o} value={o}>{o}</option>)}
        </Select>
      );
    }
    if (p.type === "select" || dw === "select") {
      return (
        <Select value={String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)}>
          {(p.options || []).map((o) => {
            const tag = /^\[[^\]]*\]\s*-\s*/.test(o) ? o.replace(/\s*-.*$/, "") : o;
            return <option key={o} value={o} title={o}>{tag}</option>;
          })}
        </Select>
      );
    }
    if (p.type === "int" || p.type === "float") {
      return (
        <TextInput
          type="number"
          value={v === undefined || v === null ? "" : String(v)}
          onChange={(e) => setValue(p.key, p.type === "int" ? parseInt(e.target.value || "0", 10) : parseFloat(e.target.value || "0"))}
        />
      );
    }
    if (p.type === "video") {
      const fname = String(v ?? "");
      const videoSrc = fname
        ? (fname.startsWith("http") ? fname : client.abs(`/outputs/${fname}?type=input`))
        : "";
      return (
        <div
          className={`flex items-center gap-2 rounded-lg p-1 transition-all duration-150 ${dropRing(p.key)}`}
          {...dropProps(p.key, (f) => f.type.startsWith("video/"), (dropped) => {
            if (dropped[0]) uploadMedia(p, dropped[0]);
          })}
        >
          {videoSrc && !mediaHidden && (
            <video
              src={videoSrc}
              muted
              playsInline
              preload="metadata"
              className="h-36 w-auto max-w-60 rounded-lg border border-border object-cover shadow-[var(--shadow-panel)]"
            />
          )}
          <TextInput
            value={fname}
            onChange={(e) => setValue(p.key, e.target.value)}
            placeholder="https://… (o carica un file)"
          />
          <input
            ref={(el) => { fileRefs.current[p.key] = el; }}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) uploadMedia(p, f);
            }}
          />
          <button
            onClick={() => fileRefs.current[p.key]?.click()}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-bg-elev/50 px-3 py-1.5 text-xs text-muted transition-all duration-150 hover:border-accent/60 hover:text-accent"
          >
            <Film size={14} /> {fname ? t.changeVideo : t.uploadVideo}
          </button>
        </div>
      );
    }
    if (p.type === "audio") {
      const fname = String(v ?? "");
      return (
        <div
          className={`flex items-center gap-2 rounded-lg p-1 transition-all duration-150 ${dropRing(p.key)}`}
          {...dropProps(p.key, (f) => f.type.startsWith("audio/"), (dropped) => {
            if (dropped[0]) uploadMedia(p, dropped[0]);
          })}
        >
          <TextInput
            value={fname}
            onChange={(e) => setValue(p.key, e.target.value)}
            placeholder="https://… (o carica un file)"
          />
          <input
            ref={(el) => { fileRefs.current[p.key] = el; }}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) uploadMedia(p, f);
            }}
          />
          <button
            onClick={() => fileRefs.current[p.key]?.click()}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-bg-elev/50 px-3 py-1.5 text-xs text-muted transition-all duration-150 hover:border-accent/60 hover:text-accent"
          >
            <Music size={14} /> {fname ? t.changeAudio : t.uploadAudio}
          </button>
        </div>
      );
    }
    // text — wildcard_textarea or prompt gets the wildcard-autocomplete textarea
    if (dw === "wildcard_textarea") {
      return (
        <WildcardTextArea
          client={client}
          value={String(v ?? "")}
          presetPrefix={p.wildcard_prefix}
          refreshToken={dataDirVersion + wildcardsVersion * 1000}
          onChange={(nv) => setValue(p.key, nv)}
          onOpenManager={onOpenWildcards}
          onSaveSelectionAsWildcard={onSaveSelectionAsWildcard}
        />
      );
    }
    if (dw === "textarea") {
      return <TextArea value={String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)} />;
    }
    if (dw === "input") {
      return <TextInput value={String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)} />;
    }
    return String(v ?? "").length > 60 ? (
      <TextArea value={String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)} />
    ) : (
      <TextInput value={String(v ?? "")} onChange={(e) => setValue(p.key, e.target.value)} />
    );
  };

  const sections = SECTIONS.map((s) => ({
    ...s,
    params: parameters.filter((p) => {
      if (p.section) return p.section === s.title;
      return (
        s.keys.includes(p.key) ||
        (s.title === "Prompt" && p.key.endsWith(":mode")) ||
        (s.title === "Enhancer (QwenVL)" && p.key.endsWith(":style_tag"))
      );
    }),
  })).filter((s) => s.params.length > 0);
  const sectioned = new Set(sections.flatMap((s) => s.params.map((p) => p.key)));
  const rest = parameters.filter((p) => !sectioned.has(p.key));

  // Tuning params declared with "parent": "<toggleKey>" appear only while that
  // toggle is "on", in a compact two-column panel under the toggle row.
  const childPanel = (parentKey: string) => {
    const kids = parameters.filter((p) => p.parent === parentKey);
    const pv = values[parentKey];
    if (!kids.length || (pv !== "on" && pv !== true)) return null;
    return (
      <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/60 bg-bg-elev/30 p-3">
        {kids.map((k) => (
          <div key={k.key} className={isCompact(k) ? "" : "col-span-2"}>
            <Label>{k.label || k.key}</Label>
            {renderField(k)}
          </div>
        ))}
      </div>
    );
  };

  const enhanceKey = firstWithRole(parameters, "enhancer_toggle")?.key || "enhance";
  const enhanceOn = values[enhanceKey] !== false && values[enhanceKey] !== "off";
  const rawEngine = (values.enhance_engine as string | undefined) || defaultEnhancerEngine || "qwenvl";
  const enhancerMode: "off" | "qwenvl" | "prompt_assist" = !enhanceOn
    ? "off"
    : rawEngine === "prompt_assist" && chatEnabled
    ? "prompt_assist"
    : "qwenvl";

  const setEnhancerMode = (mode: "off" | "qwenvl" | "prompt_assist") => {
    if (mode === "off") {
      setValue(enhanceKey, false);
      return;
    }
    if (mode === "prompt_assist" && !chatEnabled) {
      onOpenLlmSettings?.();
      return;
    }
    setValue(enhanceKey, true);
    setValue("enhance_engine", mode);
  };

  const handlePreviewEnhance = async () => {
    const promptText = String(values[primaryPromptKey(parameters)] ?? "").trim();
    if (!promptText || !workflowId || enhancingPreview) return;
    setEnhancingPreview(true);
    onError("");
    try {
      const imgs: string[] = [];
      for (const p of parameters) {
        if (p.type === "images") imgs.push(...(imageSlots[p.key] ?? []));
      }
      const styleTagParam = parameters.find((p) => p.key.endsWith(":style_tag"));
      const res = await client.enhancePrompt({
        workflow_id: workflowId,
        prompt: promptText,
        vl_preset: String(values.vl_preset ?? ""),
        seconds: values.seconds != null ? String(values.seconds) : undefined,
        camera_tag: String(values.camera_tag ?? ""),
        style_tag: styleTagParam ? String(values[styleTagParam.key] ?? "") : "",
        style: String(values.style ?? ""),
        images: imgs,
      });
      if (res.enhanced_prompt) {
        setValue("prompt", res.enhanced_prompt);
      }
      if (res.warning) {
        onError(res.warning);
      }
    } catch (e) {
      onError(String(e));
    } finally {
      setEnhancingPreview(false);
    }
  };

  const renderRows = (params: WorkflowParam[]) => {
    const rows: React.ReactNode[] = [];
    for (let i = 0; i < params.length; i++) {
      const p = params[i];
      if (p.parent) continue; // shown inside its parent's childPanel
      if (effectiveRole(p) === "enhancer_toggle") {
        rows.push(
          <div key={p.key} className="space-y-1.5">
            <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-border bg-bg-elev/40 p-1">
              {(
                [
                  { id: "off", label: t.enhancerModeOff },
                  { id: "qwenvl", label: t.enhancerModeQwenvl },
                  { id: "prompt_assist", label: t.enhancerModeLlm },
                ] as const
              ).map((opt) => {
                const active = enhancerMode === opt.id;
                const locked = opt.id === "prompt_assist" && !chatEnabled;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEnhancerMode(opt.id)}
                    title={locked ? t.enhancerModeLlmUnavailable : opt.label}
                    className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                      active
                        ? "border border-accent/60 bg-accent/15 text-accent shadow-[0_0_10px_rgb(124_92_255/0.15)]"
                        : locked
                        ? "border border-transparent text-faint hover:border-border hover:text-muted"
                        : "border border-transparent text-muted hover:bg-panel-hover hover:text-text"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {!chatEnabled && (
              <div className="text-[10px] text-faint">{t.enhancerModeLlmUnavailable}</div>
            )}
          </div>,
        );
        const panel = childPanel(p.key);
        if (panel) rows.push(panel);
        continue;
      }
      if (isToggle(p)) {
        const toggles = [p];
        while (i + 1 < params.length && isToggle(params[i + 1]) && toggles.length < 2) {
          toggles.push(params[++i]);
        }
        rows.push(
          <div key={p.key} className={`grid gap-3 ${toggles.length > 1 ? "grid-cols-2" : ""}`}>
            {toggles.map((t) => (
              <div key={t.key} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-bg-elev/40 px-3 py-2.5">
                <span className="text-[12px] text-muted leading-tight">{t.label || t.key}</span>
                {renderField(t)}
              </div>
            ))}
          </div>,
        );
        for (const t of toggles) {
          const panel = childPanel(t.key);
          if (panel) rows.push(panel);
        }
        continue;
      }
      if (isCompact(p)) {
        const group = [p];
        while (i + 1 < params.length && !params[i + 1].parent && isCompact(params[i + 1]) && group.length < 2) {
          group.push(params[++i]);
        }
        rows.push(
          <div key={p.key} className={`grid gap-3 ${group.length > 1 ? "grid-cols-2" : ""}`}>
            {group.map((g) => (
              <div key={g.key}>
                <Label>{g.label || g.key}</Label>
                {renderField(g)}
              </div>
            ))}
          </div>,
        );
        continue;
      }
      rows.push(
        <div key={p.key}>
          <Label>{p.label || p.key}</Label>
          {renderField(p)}
        </div>,
      );
    }
    return rows;
  };

  return (
    <div className="space-y-4">
      {sections.map((s) => (
        <Card key={s.title}>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            <span className="h-3 w-[3px] rounded-full bg-gradient-to-b from-accent to-magenta" />
            {SEC_TITLES[s.title] ? String(t[SEC_TITLES[s.title]]) : s.title}
            {s.title.startsWith("Enhancer") && enhancerMode !== "off" && (
              <span className="rounded-md border border-accent/40 bg-accent/15 px-2 py-0.5 text-[9px] normal-case tracking-normal text-accent-hover">
                {enhancerMode === "prompt_assist" ? t.enhancerBadgeLlm : t.enhancerBadge}
              </span>
            )}
            {s.title === "Prompt" && (
              <span className="relative ml-auto flex items-center gap-1.5">
                {chatEnabled && workflowId && hasRole(parameters, "primary_prompt") && (
                  <button
                    type="button"
                    onClick={() => void handlePreviewEnhance()}
                    disabled={enhancingPreview || !String(values[primaryPromptKey(parameters)] ?? "").trim()}
                    title={t.enhancerBadgeLlm}
                    className="flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[10px] font-medium normal-case tracking-normal text-accent transition-colors hover:bg-accent/20 disabled:opacity-40"
                  >
                    <Sparkles size={11} className={enhancingPreview ? "animate-pulse" : ""} />
                    {enhancingPreview ? t.enhancerPreviewing : t.enhancerPreviewBtn}
                  </button>
                )}
                <button
                  onClick={toggleHistory}
                  title={t.promptTrace}
                  className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium normal-case tracking-normal transition-colors ${
                    historyOpen
                      ? "border-accent/60 bg-accent/15 text-accent"
                      : "border-border text-muted hover:border-border-strong hover:text-text"
                  }`}
                >
                  <History size={11} />
                  {t.history}
                </button>
                {historyOpen && (
                  <>
                    <button className="fixed inset-0 z-20 cursor-default" onClick={() => setHistoryOpen(false)} />
                    <div className="absolute right-0 top-full z-30 mt-1.5 flex max-h-96 w-[420px] flex-col overflow-hidden rounded-xl border border-border bg-panel shadow-[var(--shadow-panel)]">
                      <div className="flex-1 overflow-y-auto p-1.5">
                        {history === null ? (
                          <div className="px-3 py-4 text-center text-[11px] text-muted">{t.historyLoading}</div>
                        ) : history.length === 0 ? (
                          <div className="px-3 py-4 text-center text-[11px] text-muted">{t.jobsEmpty}</div>
                        ) : (
                          history.map((job) => {
                            const rawPrompt = String((job.parameters?.prompt as string) || "");
                            const expPrompt = String((job.parameters_expanded?.prompt as string) || "");
                            const firstOut = job.outputs.find((o) => o.exists !== false);
                            return (
                              <div
                                key={job.job_id}
                                className="flex items-start gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-panel-hover"
                              >
                                {firstOut && !mediaHidden && (
                                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded border border-border bg-bg">
                                    <OutputThumb output={firstOut} compact />
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setValue("prompt", rawPrompt || expPrompt);
                                    setHistoryOpen(false);
                                  }}
                                  title={`${t.usePromptOnly}: ${rawPrompt || expPrompt || job.workflow_name}`}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="line-clamp-2 text-[11px] leading-snug text-text">
                                    {rawPrompt || expPrompt || t.noPrompt}
                                  </div>
                                  {expPrompt && expPrompt !== rawPrompt && (
                                    <div className="mt-0.5 line-clamp-1 text-[10px] leading-snug text-faint">
                                      {expPrompt}
                                    </div>
                                  )}
                                  <div className="mt-1 flex items-center gap-1.5 text-[9px] text-faint">
                                    {job.status === "success" ? (
                                      <CheckCircle2 size={10} className="shrink-0 text-emerald-400" />
                                    ) : job.status === "error" ? (
                                      <AlertCircle size={10} className="shrink-0 text-danger" />
                                    ) : (
                                      <XCircle size={10} className="shrink-0 text-amber-400" />
                                    )}
                                    <span className="truncate">{job.workflow_name || job.workflow_id}</span>
                                  </div>
                                </button>
                                {onImportJob && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setHistoryOpen(false);
                                      onImportJob(job);
                                    }}
                                    title={t.importToForm}
                                    className="shrink-0 rounded-md border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/60 hover:text-accent"
                                  >
                                    <RotateCcw size={11} />
                                  </button>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                      {onOpenHistory && (
                        <div className="border-t border-border bg-bg-elev/60 p-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryOpen(false);
                              onOpenHistory();
                            }}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/10"
                          >
                            <History size={12} />
                            {t.openFullHistory}
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </span>
            )}
          </div>
          <div className="space-y-3">{renderRows(s.params)}</div>
          {s.title === "Prompt" && (
            <div className="mt-3 space-y-2 border-t border-border/60 pt-3">
              {Object.keys(jobTexts).length === 0 ? (
                <details className="group rounded-lg border border-border/60 bg-bg-elev/40">
                  <summary className="flex cursor-pointer select-none items-center gap-2 px-3 py-2 text-[12px] font-medium text-faint transition-colors hover:text-muted">
                    <ChevronRight size={12} className="transition-transform group-open:rotate-90" />
                    {t.promptTrace}
                    <span className="ml-auto text-[9px] uppercase tracking-wide">{t.traceFills}</span>
                  </summary>
                  <div className="border-t border-border/60 px-3 py-2 text-[11px] italic text-faint">
                    {t.traceBody}
                  </div>
                </details>
              ) : (
                Object.entries(jobTexts).map(([label, text]) => (
                  <details key={label} className="group rounded-lg border border-border bg-bg-elev transition-colors open:border-border-strong">
                    <summary className="flex cursor-pointer select-none items-center gap-2 px-3 py-2 text-[12px] font-medium text-muted transition-colors hover:text-text">
                      <ChevronRight size={12} className="transition-transform group-open:rotate-90" />
                      {label}
                    </summary>
                    <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words border-t border-border px-3 py-2 font-mono text-[11px] leading-relaxed text-text/80">
                      {text}
                    </pre>
                  </details>
                ))
              )}
            </div>
          )}
        </Card>
      ))}
      {rest.length > 0 && (
        <Card>
          <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            <span className="h-3 w-[3px] rounded-full bg-gradient-to-b from-accent to-magenta" />
            {t.secParameters}
          </div>
          <div className="space-y-3">{renderRows(rest)}</div>
        </Card>
      )}
      {parameters.length === 0 && (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-[12px] text-muted">
          {t.noParams}
        </div>
      )}
    </div>
  );
}
