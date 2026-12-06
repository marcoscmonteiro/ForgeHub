import clsx from "clsx";
import {
  Calendar,
  Film,
  Folder,
  HardDrive,
  ImageDown,
  Images,
  Layers,
  Music,
  RefreshCw,
  Star,
} from "lucide-react";
import type { LibraryFacetsResponse, LibrarySort } from "../api";
import { format, useT } from "../i18n";
import { formatBytes } from "./ActiveJobsBar";
import ModeSwitcher, { AppMode } from "./ModeSwitcher";

export type LibraryDatePreset = "all" | "today" | "7d" | "30d";

export interface LibraryFilters {
  q: string;
  kind: "all" | "image" | "video" | "audio";
  favoriteOnly: boolean;
  workflowId: string;
  subfolder: string;
  datePreset: LibraryDatePreset;
  sort: LibrarySort;
}

export const DEFAULT_LIBRARY_FILTERS: LibraryFilters = {
  q: "",
  kind: "all",
  favoriteOnly: false,
  workflowId: "",
  subfolder: "",
  datePreset: "all",
  sort: "mtime_desc",
};

interface Props {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  endpointId: string;
  facets: LibraryFacetsResponse | null;
  filters: LibraryFilters;
  onUpdateFilters: (patch: Partial<LibraryFilters>) => void;
  reindexing: boolean;
  reindexNotice: string | null;
  onReindex: () => void;
}

export default function LibrarySidebar({
  mode,
  onModeChange,
  endpointId,
  facets,
  filters,
  onUpdateFilters,
  reindexing,
  reindexNotice,
  onReindex,
}: Props) {
  const t = useT();

  const totalCount = facets?.total ?? 0;
  const favCount = facets?.favorites ?? 0;
  const byKind = facets?.by_kind ?? {};
  const workflows = facets?.workflows ?? [];
  const subfolders = facets?.subfolders ?? [];
  const unlinkedCount = facets?.unlinked_count ?? 0;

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
      active: !filters.favoriteOnly && filters.kind === "all",
      onClick: () => onUpdateFilters({ favoriteOnly: false, kind: "all" }),
    },
    {
      id: "favorites",
      label: t.libraryFavorites,
      icon: <Star size={13} className={filters.favoriteOnly ? "fill-amber-400 text-amber-400" : "text-amber-400/80"} />,
      count: favCount,
      active: filters.favoriteOnly,
      onClick: () => onUpdateFilters({ favoriteOnly: !filters.favoriteOnly }),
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
        <ModeSwitcher mode={mode} onChange={onModeChange} favoritesCount={favCount} />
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
        </div>

        {/* Date Period */}
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">
            <Calendar size={11} />
            {t.libraryDateFilter}
          </div>
          <div className="grid grid-cols-4 gap-1 rounded-lg border border-border bg-panel/70 p-1">
            {dateOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateFilters({ datePreset: opt.id })}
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
        </div>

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
