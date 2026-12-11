import clsx from "clsx";
import { ChevronDown, ChevronRight, Clapperboard, Image as ImageIcon, Package, Search, Star, Video } from "lucide-react";
import { useMemo, useState } from "react";
import type { Workflow } from "../api";
import { useT } from "../i18n";
import ModeSwitcher, { AppMode } from "./ModeSwitcher";

const OUTPUT_ICONS: Record<string, React.ReactNode> = {
  video: <Video size={13} />,
  image: <ImageIcon size={13} />,
  audio: <Clapperboard size={13} />,
};

interface Props {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  favoritesCount?: number;
  editorCount?: number;
  workflows: Workflow[];
  selectedId: string;
  onSelect: (id: string) => void;
  endpointId: string;
  favoriteIds: Set<string>;
  onToggleFavorite: (id: string) => void;
  favoritesOnly: boolean;
  onFavoritesOnlyChange: (value: boolean) => void;
  collapsedGroups: Set<string>;
  onToggleGroup: (cat: string) => void;
}

export default function Sidebar({
  mode,
  onModeChange,
  favoritesCount,
  editorCount,
  workflows,
  selectedId,
  onSelect,
  endpointId,
  favoriteIds,
  onToggleFavorite,
  favoritesOnly,
  onFavoritesOnlyChange,
  collapsedGroups,
  onToggleGroup,
}: Props) {
  const t = useT();
  const [query, setQuery] = useState("");

  const favoriteCount = useMemo(
    () => workflows.reduce((acc, w) => acc + (favoriteIds.has(w.id) ? 1 : 0), 0),
    [workflows, favoriteIds],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workflows.filter((w) => {
      if (favoritesOnly && !favoriteIds.has(w.id)) return false;
      if (!q) return true;
      return `${w.name} ${w.category} ${(w.tags || []).join(" ")}`.toLowerCase().includes(q);
    });
  }, [workflows, query, favoritesOnly, favoriteIds]);

  const grouped = useMemo(() => {
    const g: Record<string, Workflow[]> = {};
    for (const w of filtered) (g[w.category || "other"] ||= []).push(w);
    return g;
  }, [filtered]);

  return (
    <aside className="flex w-[290px] shrink-0 flex-col border-r border-border bg-bg-elev/70">
      <div className="border-b border-border px-4 py-4">
        <ModeSwitcher mode={mode} onChange={onModeChange} favoritesCount={favoritesCount} editorCount={editorCount} />
        <div className="relative mt-3.5">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchWorkflows}
            className="w-full rounded-lg border border-border bg-panel py-1.5 pl-8 pr-3 text-[12px] text-text outline-none transition-all placeholder:text-faint hover:border-border-strong focus:border-accent/70 focus:shadow-[var(--shadow-glow)]"
          />
        </div>
        <label className="mt-2.5 flex cursor-pointer select-none items-center gap-2 rounded-lg px-1 py-0.5 text-[11px] text-muted transition-colors hover:text-text">
          <input
            type="checkbox"
            checked={favoritesOnly}
            onChange={(e) => onFavoritesOnlyChange(e.target.checked)}
            className="h-3.5 w-3.5 cursor-pointer rounded border-border-strong bg-panel accent-accent"
          />
          <Star
            size={12}
            className={clsx(
              "shrink-0 transition-colors",
              favoritesOnly ? "fill-amber-400 text-amber-400" : "text-faint",
            )}
          />
          <span className="min-w-0 flex-1 truncate">{t.favoritesOnly}</span>
          <span className="rounded-md border border-border bg-panel px-1.5 text-[10px] font-mono text-muted">
            {favoriteCount}
          </span>
        </label>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {Object.entries(grouped).map(([cat, list]) => (
          <div key={cat} className="mb-3">
            <button
              onClick={() => onToggleGroup(cat)}
              className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint transition-colors hover:text-muted"
            >
              {collapsedGroups.has(cat) && !query.trim() ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
              {OUTPUT_ICONS[list[0]?.outputs?.[0] || ""] ?? <Package size={13} />}
              {(t.categories as Record<string, string>)[cat] ?? cat}
              <span className="ml-auto rounded-md border border-border bg-panel px-1.5 text-[10px] text-muted">
                {list.length}
              </span>
            </button>
            {!(collapsedGroups.has(cat) && !query.trim()) && list.map((w) => {
              const isFav = favoriteIds.has(w.id);
              return (
                <div
                  key={w.id}
                  className={clsx(
                    "group relative mb-0.5 flex items-center rounded-lg transition-all duration-150",
                    w.id === selectedId
                      ? "bg-accent/12 text-text shadow-[inset_0_1px_0_rgb(255_255_255/0.04)] ring-1 ring-accent/50"
                      : "text-muted hover:bg-panel-hover hover:text-text",
                  )}
                >
                  {w.id === selectedId && (
                    <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-gradient-to-b from-accent-hover to-magenta shadow-[0_0_8px_rgb(124_92_255/0.6)]" />
                  )}
                  <button
                    type="button"
                    onClick={() => onSelect(w.id)}
                    className="min-w-0 flex-1 py-2 pl-3 pr-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-tight">{w.name}</span>
                      {w.provider === "comfy_cloud" && (
                        <span className="shrink-0 rounded border border-sky-400/30 bg-sky-400/10 px-1 py-0.2 text-[9px] font-semibold uppercase tracking-wide text-sky-300">
                          Comfy
                        </span>
                      )}
                      {w.is_custom && w.provider !== "comfy_cloud" && (
                        <span className="shrink-0 rounded border border-accent/35 bg-accent/10 px-1 py-0.2 text-[9px] font-semibold uppercase tracking-wide text-accent-hover">
                          Custom
                        </span>
                      )}
                    </div>
                    {w.description && (
                      <div className="mt-0.5 line-clamp-1 text-[11px] text-faint">{w.description}</div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(w.id);
                    }}
                    title={isFav ? t.removeFavorite : t.addFavorite}
                    aria-label={isFav ? t.removeFavorite : t.addFavorite}
                    aria-pressed={isFav}
                    className={clsx(
                      "mr-1.5 shrink-0 rounded-md p-1.5 transition-all",
                      isFav
                        ? "text-amber-400 hover:bg-amber-400/10"
                        : "text-faint opacity-0 hover:bg-panel hover:text-text group-hover:opacity-100 focus-visible:opacity-100",
                    )}
                  >
                    <Star size={13} className={isFav ? "fill-current" : ""} />
                  </button>
                </div>
              );
            })}
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="px-3 py-8 text-center text-[12px] text-faint">
            <div>{favoritesOnly && favoriteCount === 0 ? t.noFavoriteWorkflows : t.noWorkflows}</div>
            {favoritesOnly && (
              <button
                type="button"
                onClick={() => onFavoritesOnlyChange(false)}
                className="mt-2.5 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent transition-colors hover:bg-accent/20"
              >
                {t.showAllWorkflows}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-border px-4 py-3">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-panel px-3 py-2 text-[11px]">
          <span className={clsx(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            endpointId ? "bg-success shadow-[0_0_8px_rgb(52_211_153/0.6)]" : "bg-danger shadow-[0_0_8px_rgb(255_92_108/0.6)]",
          )} />
          <span className="shrink-0 text-faint">endpoint</span>
          <span className="truncate font-mono text-muted">{endpointId || "not set"}</span>
        </div>
      </div>
    </aside>
  );
}
