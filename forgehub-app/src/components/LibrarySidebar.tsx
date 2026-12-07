import clsx from "clsx";
import {
  Calendar,
  Check,
  Film,
  Filter,
  Folder,
  FolderHeart,
  FolderOpen,
  FolderUp,
  HardDrive,
  ImageDown,
  Images,
  Layers,
  Music,
  Pencil,
  Plus,
  RefreshCw,
  Star,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import type { LibraryFacetsResponse, LibrarySort } from "../api";
import { format, useT } from "../i18n";
import { toLocalYmd } from "../utils/libraryDates";
import { formatBytes } from "./ActiveJobsBar";
import ModeSwitcher, { AppMode } from "./ModeSwitcher";

export type LibraryDatePreset = "all" | "today" | "7d" | "30d" | "custom";

export interface LibraryFilters {
  q: string;
  kind: "all" | "image" | "video" | "audio";
  favoriteOnly: boolean;
  excludeFavorites: boolean;
  workflowId: string;
  subfolder: string;
  tag: string;
  collectionId: string;
  datePreset: LibraryDatePreset;
  dateFrom: string;
  dateTo: string;
  sort: LibrarySort;
}

export const DEFAULT_LIBRARY_FILTERS: LibraryFilters = {
  q: "",
  kind: "all",
  favoriteOnly: false,
  excludeFavorites: false,
  workflowId: "",
  subfolder: "",
  tag: "",
  collectionId: "",
  datePreset: "all",
  dateFrom: "",
  dateTo: "",
  sort: "mtime_desc",
};

interface Props {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  endpointId: string;
  editorCount?: number;
  facets: LibraryFacetsResponse | null;
  filters: LibraryFilters;
  onUpdateFilters: (patch: Partial<LibraryFilters>) => void;
  reindexing: boolean;
  reindexNotice: string | null;
  onReindex: () => void;
  onOpenOutputsFolder?: () => void;
  onOpenExport?: () => void;
  onCreateCollection: (name: string) => Promise<void>;
  onRenameCollection: (id: string, name: string) => Promise<void>;
  onDeleteCollection: (id: string) => Promise<void>;
}

export default function LibrarySidebar({
  mode,
  onModeChange,
  endpointId,
  editorCount,
  facets,
  filters,
  onUpdateFilters,
  reindexing,
  reindexNotice,
  onReindex,
  onOpenOutputsFolder,
  onOpenExport,
  onCreateCollection,
  onRenameCollection,
  onDeleteCollection,
}: Props) {
  const t = useT();
  const [creatingCol, setCreatingCol] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [colBusy, setColBusy] = useState(false);
  const [customDateExpanded, setCustomDateExpanded] = useState(false);

  const totalCount = facets?.total ?? 0;
  const favCount = facets?.favorites ?? 0;
  const byKind = facets?.by_kind ?? {};
  const workflows = facets?.workflows ?? [];
  const subfolders = facets?.subfolders ?? [];
  const tags = facets?.tags ?? [];
  const collections = facets?.collections ?? [];
  const unlinkedCount = facets?.unlinked_count ?? 0;

  async function submitCreateCollection() {
    const cleaned = newColName.trim();
    if (!cleaned || colBusy) return;
    setColBusy(true);
    try {
      await onCreateCollection(cleaned);
      setNewColName("");
      setCreatingCol(false);
    } finally {
      setColBusy(false);
    }
  }

  async function submitRenameCollection(id: string) {
    const cleaned = renameValue.trim();
    if (!cleaned || colBusy) return;
    setColBusy(true);
    try {
      await onRenameCollection(id, cleaned);
      setRenamingId(null);
      setRenameValue("");
    } finally {
      setColBusy(false);
    }
  }

  async function confirmDeleteCollection(id: string, name: string) {
    if (colBusy) return;
    if (!window.confirm(format(t.libraryDeleteCollectionConfirm, name))) return;
    setColBusy(true);
    try {
      await onDeleteCollection(id);
    } finally {
      setColBusy(false);
    }
  }

  const quickViews: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    count: number;
    active: boolean;
    onClick: () => void;
  }> = [
    {
      id: "all",
      label: t.libraryAllMedia,
      icon: <Images size={13} />,
      count: totalCount,
      active: !filters.favoriteOnly && !filters.excludeFavorites && filters.kind === "all",
      onClick: () => onUpdateFilters({ favoriteOnly: false, excludeFavorites: false, kind: "all" }),
    },
    {
      id: "favorites",
      label: t.libraryFavorites,
      icon: <Star size={13} className={filters.favoriteOnly ? "fill-amber-400 text-amber-400" : "text-amber-400/80"} />,
      count: favCount,
      active: filters.favoriteOnly,
      onClick: () =>
        onUpdateFilters({
          favoriteOnly: !filters.favoriteOnly,
          excludeFavorites: false,
        }),
    },
    {
      id: "image",
      label: t.filter_image,
      icon: <ImageDown size={13} />,
      count: byKind.image ?? 0,
      active: filters.kind === "image",
      onClick: () => onUpdateFilters({ kind: filters.kind === "image" ? "all" : "image" }),
    },
    {
      id: "video",
      label: t.filter_video,
      icon: <Film size={13} />,
      count: byKind.video ?? 0,
      active: filters.kind === "video",
      onClick: () => onUpdateFilters({ kind: filters.kind === "video" ? "all" : "video" }),
    },
    {
      id: "audio",
      label: t.filter_audio,
      icon: <Music size={13} />,
      count: byKind.audio ?? 0,
      active: filters.kind === "audio",
      onClick: () => onUpdateFilters({ kind: filters.kind === "audio" ? "all" : "audio" }),
    },
  ];

  const dateOptions: Array<{ id: LibraryDatePreset; label: string }> = [
    { id: "all", label: t.libraryDateAll },
    { id: "today", label: t.libraryDateToday },
    { id: "7d", label: t.libraryDate7d },
    { id: "30d", label: t.libraryDate30d },
  ];

  return (
    <aside className="flex w-[290px] shrink-0 flex-col border-r border-border bg-bg-elev/70">
      <div className="border-b border-border px-4 py-4">
        <ModeSwitcher mode={mode} onChange={onModeChange} favoritesCount={favCount} editorCount={editorCount} />
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {/* Quick Views */}
        <div className="space-y-0.5">
          {quickViews.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={v.onClick}
              className={clsx(
                "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium transition-all duration-150",
                v.active
                  ? "bg-accent/14 text-text ring-1 ring-accent/45"
                  : "text-muted hover:bg-panel-hover hover:text-text",
              )}
            >
              <span className={v.active ? "text-accent-hover" : "text-muted"}>{v.icon}</span>
              <span className="min-w-0 flex-1 truncate text-left">{v.label}</span>
              <span className="rounded-md border border-border bg-panel px-1.5 font-mono text-[10px] tabular-nums text-muted">
                {v.count}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              if (filters.excludeFavorites) {
                onUpdateFilters({
                  excludeFavorites: false,
                  datePreset: "all",
                  dateFrom: "",
                  dateTo: "",
                });
              } else {
                const cutoff = new Date(Date.now() - 30 * 86400_000);
                onUpdateFilters({
                  favoriteOnly: false,
                  excludeFavorites: true,
                  datePreset: "custom",
                  dateFrom: "",
                  dateTo: toLocalYmd(cutoff),
                  sort: "size_desc",
                });
              }
            }}
            className={clsx(
              "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-all duration-150",
              filters.excludeFavorites
                ? "bg-amber-400/14 text-amber-300 ring-1 ring-amber-400/45"
                : "text-muted hover:bg-panel-hover hover:text-text",
            )}
          >
            <Filter size={12} className={filters.excludeFavorites ? "text-amber-300" : "text-muted"} />
            <span className="min-w-0 flex-1 truncate text-left">{t.libraryCleanupPreset}</span>
          </button>
        </div>

        {/* Date Period */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">
              <Calendar size={11} />
              {t.libraryDateFilter}
            </span>
            <button
              type="button"
              onClick={() => setCustomDateExpanded((v) => !v)}
              className={clsx(
                "rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors",
                customDateExpanded || filters.datePreset === "custom"
                  ? "bg-accent/18 text-accent-hover ring-1 ring-accent/40"
                  : "text-muted hover:bg-panel-hover hover:text-text",
              )}
            >
              {t.libraryDateCustom}
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1 rounded-lg border border-border bg-panel/70 p-1">
            {dateOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setCustomDateExpanded(false);
                  onUpdateFilters({ datePreset: opt.id, dateFrom: "", dateTo: "" });
                }}
                className={clsx(
                  "rounded-md px-1.5 py-1 text-[11px] font-medium transition-colors",
                  filters.datePreset === opt.id
                    ? "bg-accent/20 text-accent-hover ring-1 ring-accent/40"
                    : "text-muted hover:text-text",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {(customDateExpanded || filters.datePreset === "custom") && (
            <div className="mt-1.5 space-y-1.5 rounded-lg border border-border bg-panel/60 p-2">
              <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1.5">
                <label className="text-[10px] font-medium uppercase tracking-wider text-faint">
                  {t.libraryDateFrom}
                </label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  max={filters.dateTo || undefined}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    onUpdateFilters({
                      datePreset: nextFrom || filters.dateTo ? "custom" : "all",
                      dateFrom: nextFrom,
                    });
                  }}
                  className="min-w-0 w-full rounded-md border border-border bg-bg-elev px-2 py-1 font-mono text-[11px] text-text outline-none transition-colors [color-scheme:dark] focus:border-accent/60"
                />
                <label className="text-[10px] font-medium uppercase tracking-wider text-faint">
                  {t.libraryDateTo}
                </label>
                <input
                  type="date"
                  value={filters.dateTo}
                  min={filters.dateFrom || undefined}
                  onChange={(e) => {
                    const nextTo = e.target.value;
                    onUpdateFilters({
                      datePreset: filters.dateFrom || nextTo ? "custom" : "all",
                      dateTo: nextTo,
                    });
                  }}
                  className="min-w-0 w-full rounded-md border border-border bg-bg-elev px-2 py-1 font-mono text-[11px] text-text outline-none transition-colors [color-scheme:dark] focus:border-accent/60"
                />
              </div>
              {(filters.dateFrom || filters.dateTo) && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => onUpdateFilters({ datePreset: "all", dateFrom: "", dateTo: "" })}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted transition-colors hover:bg-panel-hover hover:text-text"
                  >
                    <X size={10} />
                    <span>{t.libraryClearFilters}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Collections */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">
              <FolderHeart size={11} />
              {t.libraryCollections}
            </span>
            <button
              type="button"
              onClick={() => {
                setCreatingCol((v) => !v);
                setNewColName("");
              }}
              title={t.libraryNewCollection}
              className="rounded p-0.5 text-muted transition-colors hover:bg-panel-hover hover:text-accent"
            >
              {creatingCol ? <X size={12} /> : <Plus size={12} />}
            </button>
          </div>

          {creatingCol && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCreateCollection();
              }}
              className="mb-1.5 flex items-center gap-1"
            >
              <input
                type="text"
                autoFocus
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setCreatingCol(false);
                    setNewColName("");
                  }
                }}
                placeholder={t.libraryCollectionNamePlaceholder}
                className="min-w-0 flex-1 rounded-md border border-accent/50 bg-panel px-2 py-1 text-[11px] text-text outline-none placeholder:text-faint"
              />
              <button
                type="submit"
                disabled={!newColName.trim() || colBusy}
                className="rounded-md border border-accent/50 bg-accent/15 p-1 text-accent-hover hover:bg-accent/25 disabled:opacity-40"
              >
                <Check size={12} />
              </button>
            </form>
          )}

          {collections.length === 0 && !creatingCol ? (
            <div className="px-2 py-1 text-[11px] italic text-faint">{t.libraryNoCollections}</div>
          ) : (
            <div className="space-y-0.5">
              {collections.map((col) => {
                const active = filters.collectionId === col.collection_id;
                const isRenaming = renamingId === col.collection_id;
                if (isRenaming) {
                  return (
                    <form
                      key={col.collection_id}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submitRenameCollection(col.collection_id);
                      }}
                      className="flex items-center gap-1 px-1 py-0.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setRenamingId(null);
                            setRenameValue("");
                          }
                        }}
                        className="min-w-0 flex-1 rounded-md border border-accent/50 bg-panel px-2 py-1 text-[11px] text-text outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!renameValue.trim() || colBusy}
                        className="rounded p-1 text-emerald-400 hover:bg-panel-hover disabled:opacity-40"
                      >
                        <Check size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="rounded p-1 text-muted hover:bg-panel-hover"
                      >
                        <X size={11} />
                      </button>
                    </form>
                  );
                }
                return (
                  <div
                    key={col.collection_id}
                    className={clsx(
                      "group flex items-center gap-1 rounded-lg transition-colors",
                      active
                        ? "bg-accent/14 text-text ring-1 ring-accent/45"
                        : "text-muted hover:bg-panel-hover hover:text-text",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFilters({ collectionId: active ? "" : col.collection_id })
                      }
                      title={col.name}
                      className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-2.5 pr-1 text-left text-[12px]"
                    >
                      <span className="min-w-0 flex-1 truncate">{col.name}</span>
                      <span className="rounded-md border border-border bg-panel px-1.5 font-mono text-[10px] tabular-nums text-muted">
                        {col.count}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingId(col.collection_id);
                        setRenameValue(col.name);
                      }}
                      title={t.libraryRenameCollection}
                      className="rounded p-1 text-faint opacity-0 transition-opacity hover:text-text group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Pencil size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void confirmDeleteCollection(col.collection_id, col.name);
                      }}
                      title={t.delete}
                      className="mr-1 rounded p-1 text-faint opacity-0 transition-opacity hover:text-danger group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Tags Cloud */}
        {tags.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">
              <Tag size={11} />
              {t.libraryTags}
            </div>
            <div className="flex flex-wrap gap-1">
              {tags.map((tg) => {
                const active = filters.tag === tg.tag;
                return (
                  <button
                    key={tg.tag}
                    type="button"
                    onClick={() => onUpdateFilters({ tag: active ? "" : tg.tag })}
                    className={clsx(
                      "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors",
                      active
                        ? "border-accent/60 bg-accent/18 text-accent-hover"
                        : "border-border bg-panel/70 text-muted hover:border-border-strong hover:text-text",
                    )}
                  >
                    <span>#{tg.tag}</span>
                    <span className="font-mono text-[9px] text-faint">{tg.count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Workflows Facet */}
        {(workflows.length > 0 || unlinkedCount > 0) && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">
              <Layers size={11} />
              {t.libraryWorkflowsFilter}
            </div>
            <div className="space-y-0.5">
              {workflows.map((wf) => {
                const active = filters.workflowId === wf.workflow_id;
                return (
                  <button
                    key={wf.workflow_id}
                    type="button"
                    onClick={() => onUpdateFilters({ workflowId: active ? "" : wf.workflow_id })}
                    title={wf.workflow_name || wf.workflow_id}
                    className={clsx(
                      "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] transition-colors",
                      active
                        ? "bg-accent/14 text-text ring-1 ring-accent/45"
                        : "text-muted hover:bg-panel-hover hover:text-text",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate text-left">
                      {wf.workflow_name || wf.workflow_id}
                    </span>
                    <span className="rounded-md border border-border bg-panel px-1.5 font-mono text-[10px] tabular-nums text-muted">
                      {wf.count}
                    </span>
                  </button>
                );
              })}
              {unlinkedCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateFilters({ workflowId: filters.workflowId === "__none__" ? "" : "__none__" })
                  }
                  className={clsx(
                    "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] transition-colors",
                    filters.workflowId === "__none__"
                      ? "bg-accent/14 text-text ring-1 ring-accent/45"
                      : "text-muted hover:bg-panel-hover hover:text-text",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate text-left italic">{t.libraryUnlinkedOutputs}</span>
                  <span className="rounded-md border border-border bg-panel px-1.5 font-mono text-[10px] tabular-nums text-muted">
                    {unlinkedCount}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Subfolders Facet */}
        {subfolders.length > 0 && (
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">
              <Folder size={11} />
              {t.librarySubfoldersFilter}
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateFilters({ subfolder: filters.subfolder === "__root__" ? "" : "__root__" })
                }
                className={clsx(
                  "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] transition-colors",
                  filters.subfolder === "__root__"
                    ? "bg-accent/14 text-text ring-1 ring-accent/45"
                    : "text-muted hover:bg-panel-hover hover:text-text",
                )}
              >
                <span className="min-w-0 flex-1 truncate text-left">{t.libraryRootFolder}</span>
              </button>
              {subfolders.map((sf) => {
                const active = filters.subfolder === sf.subfolder;
                return (
                  <button
                    key={sf.subfolder}
                    type="button"
                    onClick={() => onUpdateFilters({ subfolder: active ? "" : sf.subfolder })}
                    title={sf.subfolder}
                    className={clsx(
                      "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] transition-colors",
                      active
                        ? "bg-accent/14 text-text ring-1 ring-accent/45"
                        : "text-muted hover:bg-panel-hover hover:text-text",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate text-left font-mono text-[11px]">
                      {sf.subfolder}
                    </span>
                    <span className="rounded-md border border-border bg-panel px-1.5 font-mono text-[10px] tabular-nums text-muted">
                      {sf.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer: Disk usage + Sync folder + Endpoint */}
      <div className="space-y-2 border-t border-border px-4 py-3">
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <HardDrive size={12} className="shrink-0 text-faint" />
            <span className="truncate font-mono tabular-nums">
              {format(t.libraryStorageUsage, totalCount, formatBytes(facets?.total_bytes ?? 0))}
            </span>
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {onOpenOutputsFolder && (
              <button
                type="button"
                onClick={onOpenOutputsFolder}
                title={t.libraryOpenOutputsFolder}
                className="inline-flex items-center rounded-md border border-border bg-panel p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-text"
              >
                <FolderOpen size={11} />
              </button>
            )}
            {onOpenExport && (
              <button
                type="button"
                onClick={onOpenExport}
                title={t.libraryExport}
                className="inline-flex items-center rounded-md border border-border bg-panel p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-text"
              >
                <FolderUp size={11} />
              </button>
            )}
            <button
              type="button"
              onClick={onReindex}
              disabled={reindexing}
              title={t.libraryReindex}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-panel px-2 py-1 text-[10px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text disabled:opacity-50"
            >
              <RefreshCw size={11} className={reindexing ? "animate-spin text-accent" : ""} />
              {reindexing ? t.libraryReindexing : t.libraryReindex}
            </button>
          </div>
        </div>

        {reindexNotice && (
          <div className="truncate rounded-md border border-accent/35 bg-accent/10 px-2 py-1 text-[10px] text-accent-hover">
            {reindexNotice}
          </div>
        )}

        <div className="flex items-center gap-2 rounded-lg border border-border bg-panel px-3 py-2 text-[11px]">
          <span
            className={clsx(
              "h-1.5 w-1.5 shrink-0 rounded-full",
              endpointId ? "bg-success shadow-[0_0_8px_rgb(52_211_153/0.6)]" : "bg-danger shadow-[0_0_8px_rgb(255_92_108/0.6)]",
            )}
          />
          <span className="shrink-0 text-faint">endpoint</span>
          <span className="truncate font-mono text-muted">{endpointId || "not set"}</span>
        </div>
      </div>
    </aside>
  );
}
