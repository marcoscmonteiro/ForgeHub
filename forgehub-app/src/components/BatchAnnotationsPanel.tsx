import clsx from "clsx";
import {
  AlertTriangle,
  Check,
  EyeOff,
  FolderHeart,
  Layers,
  Minus,
  Plus,
  Star,
  StickyNote,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import type { BatchNotesMode, LibraryCollectionFacet, LibraryItem } from "../api";
import { format, useT } from "../i18n";
import { formatBytes } from "./ActiveJobsBar";
import OutputThumb from "./OutputThumb";

interface Props {
  items: LibraryItem[];
  allTags: string[];
  collections: LibraryCollectionFacet[];
  mediaHidden?: boolean;
  onBatchAnnotations: (
    items: LibraryItem[],
    opts: {
      addTags?: string[];
      removeTags?: string[];
      addCollectionIds?: string[];
      removeCollectionIds?: string[];
      notesMode?: BatchNotesMode;
      notes?: string;
    }
  ) => Promise<void>;
  onCreateAndAddBatchCollection: (items: LibraryItem[], name: string) => Promise<void>;
  onBatchFavorite: (items: LibraryItem[], favorite: boolean) => Promise<void>;
  onClose?: () => void;
}

export default function BatchAnnotationsPanel({
  items,
  allTags,
  collections,
  mediaHidden = false,
  onBatchAnnotations,
  onCreateAndAddBatchCollection,
  onBatchFavorite,
  onClose,
}: Props) {
  const t = useT();
  const datalistId = useId();
  const [tagInput, setTagInput] = useState("");
  const [newColInput, setNewColInput] = useState("");
  const [notesMode, setNotesMode] = useState<"append" | "replace">("append");
  const [notesDraft, setNotesDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [appliedFlag, setAppliedFlag] = useState(false);

  const totalBytes = useMemo(
    () => items.reduce((acc, it) => acc + (it.size || 0), 0),
    [items]
  );
  const favCount = useMemo(
    () => items.reduce((acc, it) => acc + (it.is_favorite ? 1 : 0), 0),
    [items]
  );
  const withNotesCount = useMemo(
    () => items.reduce((acc, it) => acc + ((it.notes || "").trim() ? 1 : 0), 0),
    [items]
  );

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of items) {
      for (const tg of it.tags ?? []) {
        counts.set(tg, (counts.get(tg) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [items]);

  const colCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const it of items) {
      for (const cid of it.collection_ids ?? []) {
        counts.set(cid, (counts.get(cid) ?? 0) + 1);
      }
    }
    return counts;
  }, [items]);

  const flashApplied = () => {
    setAppliedFlag(true);
    window.setTimeout(() => setAppliedFlag(false), 1600);
  };

  async function commitTags(raw: string) {
    const parsed = Array.from(
      new Set(
        raw
          .split(",")
          .map((s) => s.trim().replace(/^#+/, "").toLowerCase())
          .filter(Boolean)
      )
    );
    if (!parsed.length || busy) return;
    setBusy(true);
    try {
      await onBatchAnnotations(items, { addTags: parsed });
      setTagInput("");
      flashApplied();
    } finally {
      setBusy(false);
    }
  }

  async function removeTagFromAll(tag: string) {
    if (busy) return;
    setBusy(true);
    try {
      await onBatchAnnotations(items, { removeTags: [tag] });
      flashApplied();
    } finally {
      setBusy(false);
    }
  }

  async function applyTagToAll(tag: string) {
    if (busy) return;
    setBusy(true);
    try {
      await onBatchAnnotations(items, { addTags: [tag] });
      flashApplied();
    } finally {
      setBusy(false);
    }
  }

  async function toggleCollectionTriState(colId: string, curCount: number) {
    if (busy) return;
    setBusy(true);
    try {
      if (curCount === items.length) {
        await onBatchAnnotations(items, { removeCollectionIds: [colId] });
      } else {
        await onBatchAnnotations(items, { addCollectionIds: [colId] });
      }
      flashApplied();
    } finally {
      setBusy(false);
    }
  }

  async function submitNewCollection() {
    const cleaned = newColInput.trim();
    if (!cleaned || busy) return;
    setBusy(true);
    try {
      await onCreateAndAddBatchCollection(items, cleaned);
      setNewColInput("");
      flashApplied();
    } finally {
      setBusy(false);
    }
  }

  async function applyNotes() {
    const cleaned = notesDraft.trim();
    if (busy) return;
    if (notesMode === "append" && !cleaned) return;
    setBusy(true);
    try {
      await onBatchAnnotations(items, { notesMode, notes: cleaned });
      setNotesDraft("");
      flashApplied();
    } finally {
      setBusy(false);
    }
  }

  async function clearAllNotes() {
    if (busy || withNotesCount === 0) return;
    if (!window.confirm(format(t.libraryBatchNotesClearConfirm, items.length))) return;
    setBusy(true);
    try {
      await onBatchAnnotations(items, { notesMode: "clear" });
      setNotesDraft("");
      flashApplied();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col bg-bg/95 text-text">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border bg-panel/80 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Layers size={15} className="shrink-0 text-accent" />
          <h3 className="truncate text-[13px] font-bold tracking-tight">
            {format(t.libraryBatchTitle, items.length)}
          </h3>
          {appliedFlag && (
            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
              <Check size={9} />
              {t.libraryBatchApplied}
            </span>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border p-1.5 text-muted transition-colors hover:border-border-strong hover:text-text"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {/* Selection summary + mini strip */}
        <div className="space-y-2.5 rounded-xl border border-border bg-panel/50 p-3">
          <div className="flex items-center gap-1.5">
            {items.slice(0, 4).map((it) => (
              <div
                key={`${it.subfolder}/${it.filename}`}
                className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md border border-border bg-bg"
                title={it.filename}
              >
                {mediaHidden ? (
                  <div className="flex h-full w-full items-center justify-center text-faint">
                    <EyeOff size={14} />
                  </div>
                ) : (
                  <OutputThumb output={it} compact />
                )}
              </div>
            ))}
            {items.length > 4 && (
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-dashed border-border bg-bg-elev font-mono text-[11px] font-semibold text-muted">
                +{items.length - 4}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
            <span className="font-mono tabular-nums">
              {format(t.libraryBatchSummary, items.length, formatBytes(totalBytes), favCount)}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void onBatchFavorite(items, true)}
                className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-400/12 px-2 py-1 text-[10px] font-semibold text-amber-300 transition-colors hover:bg-amber-400/22 disabled:opacity-40"
              >
                <Star size={10} className="fill-current" />
                {t.libraryBatchFavorite}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onBatchFavorite(items, false)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-bg-elev px-2 py-1 text-[10px] font-medium text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-40"
              >
                <Star size={10} />
                {t.libraryBatchUnfavorite}
              </button>
            </div>
          </div>
        </div>

        {/* Tags */}
        <div className="space-y-2 rounded-xl border border-border bg-panel/40 p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
            <Tag size={11} className="text-accent" />
            {t.libraryTags}
          </div>

          {tagCounts.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {tagCounts.map(([tag, count]) => {
                const isAll = count === items.length;
                return (
                  <span
                    key={tag}
                    className={clsx(
                      "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium",
                      isAll
                        ? "border-accent/45 bg-accent/15 text-accent-hover"
                        : "border-border bg-bg-elev text-muted"
                    )}
                  >
                    <span>
                      #{tag}
                      {!isAll && (
                        <span className="ml-1 font-mono text-[9px] text-faint">
                          ({count}/{items.length})
                        </span>
                      )}
                    </span>
                    {!isAll && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void applyTagToAll(tag)}
                        title={t.libraryBatchTagsApplyAll}
                        className="rounded text-emerald-400 hover:bg-emerald-400/15"
                      >
                        <Plus size={10} />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeTagFromAll(tag)}
                      title={t.libraryBatchTagsRemoveAll}
                      className="rounded text-muted hover:text-danger"
                    >
                      <X size={10} />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void commitTags(tagInput);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              list={datalistId}
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder={t.libraryAddTagPlaceholder}
              disabled={busy}
              className="min-w-0 flex-1 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] text-text outline-none placeholder:text-faint focus:border-accent/60"
            />
            <button
              type="submit"
              disabled={!tagInput.trim() || busy}
              className="rounded-lg border border-accent/50 bg-accent/15 px-2.5 py-1.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/25 disabled:opacity-40"
            >
              <Plus size={12} />
            </button>
            <datalist id={datalistId}>
              {allTags.map((tg) => (
                <option key={tg} value={tg} />
              ))}
            </datalist>
          </form>
        </div>

        {/* Collections (tri-state) */}
        <div className="space-y-2 rounded-xl border border-border bg-panel/40 p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
            <FolderHeart size={11} className="text-accent" />
            {t.libraryCollections}
          </div>

          {collections.length > 0 ? (
            <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
              {collections.map((col) => {
                const count = colCounts.get(col.collection_id) ?? 0;
                const state: "all" | "partial" | "none" =
                  count === items.length ? "all" : count > 0 ? "partial" : "none";
                return (
                  <button
                    key={col.collection_id}
                    type="button"
                    disabled={busy}
                    onClick={() => void toggleCollectionTriState(col.collection_id, count)}
                    className={clsx(
                      "flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors disabled:opacity-50",
                      state === "all"
                        ? "border-accent/45 bg-accent/12 text-text"
                        : state === "partial"
                        ? "border-accent/30 bg-bg-elev text-text"
                        : "border-border/70 bg-bg-elev/60 text-muted hover:border-border-strong hover:text-text"
                    )}
                  >
                    <span
                      className={clsx(
                        "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                        state !== "none"
                          ? "border-accent bg-accent text-white"
                          : "border-border-strong bg-panel"
                      )}
                    >
                      {state === "all" && <Check size={10} />}
                      {state === "partial" && <Minus size={10} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{col.name}</span>
                    <span className="font-mono text-[10px] tabular-nums text-faint">
                      {count}/{items.length}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="text-[11px] italic text-faint">{t.libraryNoCollections}</div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitNewCollection();
            }}
            className="flex items-center gap-1.5 pt-1"
          >
            <input
              type="text"
              value={newColInput}
              onChange={(e) => setNewColInput(e.target.value)}
              placeholder={t.libraryBatchCreateAndAdd}
              disabled={busy}
              className="min-w-0 flex-1 rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] text-text outline-none placeholder:text-faint focus:border-accent/60"
            />
            <button
              type="submit"
              disabled={!newColInput.trim() || busy}
              className="rounded-lg border border-accent/50 bg-accent/15 px-2.5 py-1.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/25 disabled:opacity-40"
            >
              <Plus size={12} />
            </button>
          </form>
        </div>

        {/* Notes (Append / Replace / Clear) */}
        <div className="space-y-2 rounded-xl border border-border bg-panel/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
              <StickyNote size={11} className="text-accent" />
              {t.libraryNotes}
            </span>
            {withNotesCount > 0 && (
              <span className="font-mono text-[10px] text-faint">
                {format(t.libraryBatchNotesCount, withNotesCount, items.length)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-bg-elev p-1">
            <button
              type="button"
              onClick={() => setNotesMode("append")}
              className={clsx(
                "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                notesMode === "append"
                  ? "bg-accent/20 text-accent-hover ring-1 ring-accent/40"
                  : "text-muted hover:text-text"
              )}
            >
              {t.libraryBatchNotesAppend}
            </button>
            <button
              type="button"
              onClick={() => setNotesMode("replace")}
              className={clsx(
                "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                notesMode === "replace"
                  ? "bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40"
                  : "text-muted hover:text-text"
              )}
            >
              {t.libraryBatchNotesReplace}
            </button>
          </div>

          {notesMode === "replace" && withNotesCount > 0 && (
            <div className="flex items-start gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2.5 py-1.5 text-[10px] text-amber-300">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" />
              <span>{format(t.libraryBatchNotesReplaceWarn, withNotesCount)}</span>
            </div>
          )}

          <textarea
            rows={3}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                void applyNotes();
              }
            }}
            placeholder={t.libraryNotesPlaceholder}
            disabled={busy}
            className="w-full resize-y rounded-lg border border-border bg-bg-elev px-2.5 py-1.5 text-[11px] leading-snug text-text outline-none placeholder:text-faint focus:border-accent/60"
          />

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={busy || withNotesCount === 0}
              onClick={() => void clearAllNotes()}
              className="inline-flex items-center gap-1 rounded-lg border border-danger/35 bg-danger/10 px-2.5 py-1.5 text-[11px] font-medium text-danger transition-colors hover:bg-danger/20 disabled:opacity-40"
            >
              <Trash2 size={11} />
              {t.libraryBatchNotesClear}
            </button>
            <button
              type="button"
              disabled={busy || (notesMode === "append" && !notesDraft.trim())}
              onClick={() => void applyNotes()}
              className="inline-flex items-center gap-1 rounded-lg border border-accent/50 bg-accent/15 px-3 py-1.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/25 disabled:opacity-40"
            >
              <Check size={12} />
              {t.libraryBatchApplyNotes}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
