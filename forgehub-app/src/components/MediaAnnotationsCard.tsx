import clsx from "clsx";
import { Check, ChevronRight, FolderHeart, Plus, StickyNote, Tag, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type { LibraryCollectionFacet, LibraryItem } from "../api";
import { useT } from "../i18n";

interface Props {
  item: LibraryItem;
  allTags: string[];
  collections: LibraryCollectionFacet[];
  onSaveAnnotations: (o: LibraryItem, patch: { notes?: string; tags?: string[] }) => Promise<void>;
  onToggleCollection: (o: LibraryItem, collectionId: string, add: boolean) => Promise<void>;
  onCreateAndAddCollection: (o: LibraryItem, name: string) => Promise<void>;
}

export default function MediaAnnotationsCard({
  item,
  allTags,
  collections,
  onSaveAnnotations,
  onToggleCollection,
  onCreateAndAddCollection,
}: Props) {
  const t = useT();
  const datalistId = useId();
  const [tagInput, setTagInput] = useState("");
  const [notesDraft, setNotesDraft] = useState(item.notes || "");
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [newColInput, setNewColInput] = useState("");

  const itemKey = `${item.subfolder}/${item.filename}`;
  useEffect(() => {
    setNotesDraft(item.notes || "");
    setTagInput("");
    setSavedFlag(false);
    setColMenuOpen(false);
    setNewColInput("");
  }, [itemKey, item.notes]);

  const itemTags = item.tags ?? [];
  const itemColIds = new Set(item.collection_ids ?? []);

  async function commitTag(raw: string) {
    const cleaned = raw.trim().replace(/^#+/, "").toLowerCase();
    if (!cleaned || saving) return;
    setTagInput("");
    if (itemTags.includes(cleaned)) return;
    setSaving(true);
    try {
      await onSaveAnnotations(item, { tags: [...itemTags, cleaned] });
    } finally {
      setSaving(false);
    }
  }

  async function removeTag(tag: string) {
    if (saving) return;
    setSaving(true);
    try {
      await onSaveAnnotations(item, { tags: itemTags.filter((x) => x !== tag) });
    } finally {
      setSaving(false);
    }
  }

  async function saveNotes() {
    const next = notesDraft.trim();
    const prev = (item.notes || "").trim();
    if (next === prev || saving) return;
    setSaving(true);
    try {
      await onSaveAnnotations(item, { notes: next });
      setSavedFlag(true);
      window.setTimeout(() => setSavedFlag(false), 1600);
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateAndAdd() {
    const cleaned = newColInput.trim();
    if (!cleaned || saving) return;
    setSaving(true);
    try {
      await onCreateAndAddCollection(item, cleaned);
      setNewColInput("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <details open className="group border-b border-border bg-panel/45">
      <summary className="flex cursor-pointer select-none items-center gap-1.5 px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-muted hover:text-text">
        <ChevronRight size={12} className="transition-transform group-open:rotate-90" />
        <Tag size={11} className="text-accent" />
        <span>
          {t.libraryTags} · {t.libraryCollections} · {t.libraryNotes}
        </span>
        {(itemTags.length > 0 || itemColIds.size > 0 || !!(item.notes || "").trim()) && (
          <span className="ml-auto rounded bg-bg-elev px-1.5 py-0.5 font-mono text-[9px] font-normal text-muted">
            {itemTags.length + itemColIds.size}
          </span>
        )}
      </summary>

      <div className="space-y-2.5 border-t border-border/60 px-3 py-2.5">
        {/* Tags */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {itemTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/12 px-1.5 py-0.5 text-[10px] font-medium text-accent-hover"
              >
                <span>#{tag}</span>
                <button
                  type="button"
                  onClick={() => void removeTag(tag)}
                  disabled={saving}
                  className="rounded text-accent-hover/70 hover:text-text"
                >
                  <X size={10} />
                </button>
              </span>
            ))}
            <input
              type="text"
              list={datalistId}
              value={tagInput}
              onChange={(e) => {
                const val = e.target.value;
                if (val.endsWith(",")) {
                  void commitTag(val.slice(0, -1));
                } else {
                  setTagInput(val);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void commitTag(tagInput);
                }
              }}
              placeholder={t.libraryAddTagPlaceholder}
              className="min-w-[110px] flex-1 rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[11px] text-text outline-none placeholder:text-faint focus:border-accent/60"
            />
            <datalist id={datalistId}>
              {allTags
                .filter((tg) => !itemTags.includes(tg))
                .map((tg) => (
                  <option key={tg} value={tg} />
                ))}
            </datalist>
          </div>
        </div>

        {/* Collections */}
        <div className="relative space-y-1">
          <div className="flex flex-wrap items-center gap-1">
            {collections
              .filter((c) => itemColIds.has(c.collection_id))
              .map((c) => (
                <span
                  key={c.collection_id}
                  className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-bg-elev px-1.5 py-0.5 text-[10px] text-text"
                >
                  <FolderHeart size={10} className="text-accent" />
                  <span>{c.name}</span>
                  <button
                    type="button"
                    onClick={() => void onToggleCollection(item, c.collection_id, false)}
                    className="text-muted hover:text-danger"
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
            <button
              type="button"
              onClick={() => setColMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1 rounded-md border border-dashed border-border px-2 py-0.5 text-[10px] text-muted transition-colors hover:border-accent/50 hover:text-text"
            >
              <Plus size={10} />
              {t.libraryAddToCollection}
            </button>
          </div>

          {colMenuOpen && (
            <div className="rounded-lg border border-border-strong bg-panel p-2 shadow-[var(--shadow-pop)]">
              <div className="max-h-32 space-y-0.5 overflow-y-auto">
                {collections.map((c) => {
                  const checked = itemColIds.has(c.collection_id);
                  return (
                    <button
                      key={c.collection_id}
                      type="button"
                      onClick={() => void onToggleCollection(item, c.collection_id, !checked)}
                      className={clsx(
                        "flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[11px] transition-colors",
                        checked ? "bg-accent/15 text-text" : "text-muted hover:bg-panel-hover hover:text-text",
                      )}
                    >
                      <span
                        className={clsx(
                          "flex h-3.5 w-3.5 items-center justify-center rounded border",
                          checked ? "border-accent bg-accent text-white" : "border-border-strong",
                        )}
                      >
                        {checked && <Check size={9} />}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    </button>
                  );
                })}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleCreateAndAdd();
                }}
                className="mt-1.5 flex items-center gap-1 border-t border-border/60 pt-1.5"
              >
                <input
                  type="text"
                  value={newColInput}
                  onChange={(e) => setNewColInput(e.target.value)}
                  placeholder={t.libraryNewCollection}
                  className="min-w-0 flex-1 rounded border border-border bg-bg-elev px-2 py-1 text-[10px] text-text outline-none placeholder:text-faint focus:border-accent/60"
                />
                <button
                  type="submit"
                  disabled={!newColInput.trim() || saving}
                  className="rounded border border-accent/50 bg-accent/15 p-1 text-accent-hover hover:bg-accent/25 disabled:opacity-40"
                >
                  <Plus size={11} />
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Notes */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] text-muted">
            <span className="inline-flex items-center gap-1 font-medium">
              <StickyNote size={10} />
              {t.libraryNotes}
            </span>
            {savedFlag && (
              <span className="inline-flex items-center gap-0.5 text-[9px] text-emerald-400">
                <Check size={9} />
                {t.libraryNotesSaved}
              </span>
            )}
          </div>
          <textarea
            rows={2}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            onBlur={() => void saveNotes()}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                void saveNotes();
              }
            }}
            placeholder={t.libraryNotesPlaceholder}
            className="w-full resize-y rounded-md border border-border bg-bg-elev px-2 py-1.5 text-[11px] leading-snug text-text outline-none placeholder:text-faint focus:border-accent/60"
          />
        </div>
      </div>
    </details>
  );
}
