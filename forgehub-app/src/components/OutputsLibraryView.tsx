import clsx from "clsx";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  History,
  ImageDown,
  Images,
  ListChecks,
  Loader2,
  Maximize2,
  PanelRight,
  Search,
  Settings,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ForgeHubClient,
  JobRecord,
  LibraryFacetsResponse,
  LibraryItem,
  LibrarySort,
  OutputFile,
  OutputJobLookup,
} from "../api";
import { format, useT } from "../i18n";
import JobInspectorPanel from "./JobInspectorPanel";
import type { LibraryFilters } from "./LibrarySidebar";
import type { GalleryPaginationMode } from "./OutputsGallery";
import OutputThumb, { isAudioFile, isVideoFile } from "./OutputThumb";

interface Props {
  client: ForgeHubClient;
  facets: LibraryFacetsResponse | null;
  filters: LibraryFilters;
  onUpdateFilters: (patch: Partial<LibraryFilters>) => void;
  onClearFilters: () => void;
  paginationMode?: GalleryPaginationMode;
  pageSize?: number;
  refreshToken?: number;
  cacheVersion?: number;
  mediaHidden?: boolean;
  onToggleMediaHidden?: () => void;
  activeJobsCount?: number;
  historyOpen?: boolean;
  onToggleHistory?: () => void;
  settingsOpen?: boolean;
  onOpenSettings?: () => void;
  lightboxOpen?: boolean;
  canReference?: boolean;
  referenceKinds?: { image?: boolean; audio?: boolean; video?: boolean };
  canUsePrompt?: boolean;
  onUseAsInput?: (file: File, remoteUrl?: string) => Promise<void>;
  onImportJob?: (job: JobRecord) => void | Promise<void>;
  onUsePromptOnly?: (prompt: string) => void;
  onPreviewOutput: (output: OutputFile, list: OutputFile[], initialJob?: JobRecord | null) => void;
  onToggleFavorite: (o: OutputFile) => Promise<LibraryItem | null>;
  onBatchFavorite: (items: OutputFile[], favorite: boolean) => Promise<void>;
  onDelete: (o: OutputFile) => Promise<void>;
  onDeleteJob?: (jobId: string) => Promise<void>;
  onCancelJob?: (jobId: string) => Promise<void>;
  onOpenInHistory?: (jobId?: string) => void;
  onChanged?: () => void;
  activeJobsBar?: React.ReactNode;
}

const INSPECTOR_OPEN_KEY = "forgehub.libraryInspectorOpen";

function loadInspectorPref(): boolean {
  try {
    const raw = localStorage.getItem(INSPECTOR_OPEN_KEY);
    return raw === null ? true : raw !== "0";
  } catch {
    return true;
  }
}

function keyOf(o: Pick<OutputFile, "subfolder" | "filename">): string {
  return `${o.subfolder}/${o.filename}`;
}

function kindOf(o: Pick<OutputFile, "filename">): "image" | "video" | "audio" {
  return isVideoFile(o.filename) ? "video" : isAudioFile(o.filename) ? "audio" : "image";
}

function fmtSize(bytes?: number): string {
  if (!bytes) return "";
  return bytes >= 1 << 20 ? `${(bytes / (1 << 20)).toFixed(1)} MB` : `${(bytes / 1024).toFixed(0)} KB`;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function dateFromForPreset(preset: LibraryFilters["datePreset"]): number | undefined {
  if (preset === "today") {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return Math.floor(d.getTime() / 1000);
  }
  if (preset === "7d") return Math.floor(Date.now() / 1000) - 7 * 86400;
  if (preset === "30d") return Math.floor(Date.now() / 1000) - 30 * 86400;
  return undefined;
}

export default function OutputsLibraryView({
  client,
  facets,
  filters,
  onUpdateFilters,
  onClearFilters,
  paginationMode = "continuous",
  pageSize = 100,
  refreshToken = 0,
  cacheVersion = 0,
  mediaHidden = false,
  onToggleMediaHidden,
  activeJobsCount = 0,
  historyOpen = false,
  onToggleHistory,
  settingsOpen = false,
  onOpenSettings,
  lightboxOpen = false,
  canReference = false,
  referenceKinds,
  canUsePrompt = false,
  onUseAsInput,
  onImportJob,
  onUsePromptOnly,
  onPreviewOutput,
  onToggleFavorite,
  onBatchFavorite,
  onDelete,
  onDeleteJob,
  onCancelJob,
  onOpenInHistory,
  onChanged,
  activeJobsBar,
}: Props) {
  const t = useT();
  const [searchInput, setSearchInput] = useState(filters.q);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [items, setItems] = useState<LibraryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(loadInspectorPref);

  const [selecting, setSelecting] = useState(false);
  const [selectedMulti, setSelectedMulti] = useState<Set<string>>(new Set());
  const lastAnchorKeyRef = useRef<string | null>(null);

  const [busyDeleteKey, setBusyDeleteKey] = useState<string | null>(null);
  const [busyFavKey, setBusyFavKey] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState<"fav" | "unfav" | "download" | "delete" | null>(null);

  // Docked JobInspectorPanel state
  const [lookup, setLookup] = useState<OutputJobLookup | null>(null);
  const [loadingJob, setLoadingJob] = useState(false);
  const [inputExistence, setInputExistence] = useState<Record<string, boolean>>({});
  const jobCacheRef = useRef<Map<string, OutputJobLookup>>(new Map());
  const jobReqIdRef = useRef(0);
  const inputReqIdRef = useRef(0);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const listReqIdRef = useRef(0);

  // Keep local search input aligned when filters reset externally.
  useEffect(() => {
    setSearchInput(filters.q);
  }, [filters.q]);

  // Debounce search input -> filters.q.
  useEffect(() => {
    if (searchInput === filters.q) return;
    const timer = window.setTimeout(() => {
      onUpdateFilters({ q: searchInput });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters.q, onUpdateFilters]);

  // Reset pagination & multi-selection when query/filters/mode change.
  useEffect(() => {
    setPage(0);
    setSelectedMulti(new Set());
    lastAnchorKeyRef.current = null;
  }, [
    filters.q,
    filters.kind,
    filters.favoriteOnly,
    filters.workflowId,
    filters.subfolder,
    filters.datePreset,
    filters.sort,
    paginationMode,
    pageSize,
  ]);

  useEffect(() => {
    jobCacheRef.current.clear();
  }, [cacheVersion]);

  const toggleInspectorOpen = useCallback(() => {
    setInspectorOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(INSPECTOR_OPEN_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const fetchPage = useCallback(
    async (targetPage: number, append: boolean) => {
      const reqId = ++listReqIdRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const offset = targetPage * pageSize;
        const res = await client.listLibraryItems({
          q: filters.q,
          kind: filters.kind,
          favoriteOnly: filters.favoriteOnly,
          workflowId: filters.workflowId || undefined,
          subfolder: filters.subfolder || undefined,
          dateFrom: dateFromForPreset(filters.datePreset),
          sort: filters.sort,
          limit: pageSize,
          offset,
        });
        if (reqId !== listReqIdRef.current) return;

        if (!append && paginationMode === "paged" && targetPage > 0 && res.items.length === 0 && res.total > 0) {
          const lastPage = Math.max(0, Math.ceil(res.total / pageSize) - 1);
          setPage(lastPage);
          return;
        }

        setTotal(res.total);
        setHasMore(res.has_more);
        if (append) {
          setItems((prev) => {
            const seen = new Set(prev.map(keyOf));
            return [...prev, ...res.items.filter((o) => !seen.has(keyOf(o)))];
          });
        } else {
          setItems(res.items);
        }
      } catch {
        /* ignore transient errors */
      } finally {
        if (reqId === listReqIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [
      client,
      filters.q,
      filters.kind,
      filters.favoriteOnly,
      filters.workflowId,
      filters.subfolder,
      filters.datePreset,
      filters.sort,
      pageSize,
      paginationMode,
    ]
  );

  useEffect(() => {
    if (paginationMode === "paged") {
      void fetchPage(page, false);
    } else {
      void fetchPage(0, false);
    }
  }, [paginationMode, pageSize, page, refreshToken, fetchPage]);

  // Keep selectedKey valid whenever items change.
  useEffect(() => {
    if (items.length === 0) {
      setSelectedKey(null);
      return;
    }
    setSelectedKey((prev) => {
      if (prev && items.some((it) => keyOf(it) === prev)) return prev;
      return keyOf(items[0]);
    });
  }, [items]);

  const selectedItem = useMemo(
    () => (selectedKey ? items.find((it) => keyOf(it) === selectedKey) ?? null : null),
    [items, selectedKey]
  );

  // Load metadata for docked inspector when selectedItem changes.
  useEffect(() => {
    if (!inspectorOpen || !selectedItem) {
      setLookup(null);
      setLoadingJob(false);
      return;
    }
    const reqId = ++jobReqIdRef.current;
    const k = keyOf(selectedItem);
    const cached = jobCacheRef.current.get(k);
    if (cached) {
      setLookup(cached);
      setLoadingJob(false);
      return;
    }
    setLookup(null);
    setLoadingJob(true);
    client
      .getOutputJob(selectedItem)
      .then((res) => {
        if (reqId !== jobReqIdRef.current) return;
        jobCacheRef.current.set(k, res);
        setLookup(res);
      })
      .catch(() => {
        if (reqId !== jobReqIdRef.current) return;
        setLookup({ source: "none", job: null });
      })
      .finally(() => {
        if (reqId === jobReqIdRef.current) setLoadingJob(false);
      });
  }, [client, inspectorOpen, selectedItem, cacheVersion]);

  // Check input media existence for docked inspector.
  useEffect(() => {
    const job = lookup?.job;
    if (!job || !job.inputs) {
      setInputExistence({});
      return;
    }
    const imgs = Array.isArray(job.inputs.images)
      ? job.inputs.images.map((x) => String(x)).filter(Boolean)
      : [];
    const vid = typeof job.inputs.video === "string" && job.inputs.video ? [job.inputs.video] : [];
    const toCheck = [...imgs, ...vid];
    if (toCheck.length === 0) {
      setInputExistence({});
      return;
    }
    const reqId = ++inputReqIdRef.current;
    client
      .checkInputsExist(toCheck)
      .then((res) => {
        if (reqId === inputReqIdRef.current) setInputExistence(res);
      })
      .catch(() => {
        if (reqId === inputReqIdRef.current) setInputExistence({});
      });
  }, [client, lookup]);

  const handleToggleFavorite = useCallback(
    async (o: OutputFile, e?: React.MouseEvent) => {
      e?.stopPropagation();
      const k = keyOf(o);
      if (busyFavKey === k) return;
      setBusyFavKey(k);
      try {
        const updated = await onToggleFavorite(o);
        const nextFav = updated ? updated.is_favorite : !o.is_favorite;
        setItems((prev) => {
          if (filters.favoriteOnly && !nextFav) {
            return prev.filter((item) => keyOf(item) !== k);
          }
          return prev.map((item) =>
            keyOf(item) === k
              ? { ...item, ...(updated ?? {}), is_favorite: nextFav }
              : item
          );
        });
        if (filters.favoriteOnly && !nextFav) {
          setTotal((n) => Math.max(0, n - 1));
        }
      } finally {
        setBusyFavKey(null);
      }
    },
    [busyFavKey, filters.favoriteOnly, onToggleFavorite]
  );

  // Keyboard navigation in Library grid (disabled when Lightbox or input is focused).
  useEffect(() => {
    if (lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && selecting) {
        e.preventDefault();
        setSelecting(false);
        setSelectedMulti(new Set());
        return;
      }
      if (isEditableTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (items.length === 0) return;

      const idx = selectedKey ? items.findIndex((it) => keyOf(it) === selectedKey) : -1;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        const nextIdx = idx <= 0 ? 0 : idx - 1;
        setSelectedKey(keyOf(items[nextIdx]));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        const nextIdx = idx < 0 ? 0 : Math.min(items.length - 1, idx + 1);
        setSelectedKey(keyOf(items[nextIdx]));
      } else if (e.key === "Enter" && selectedItem && !mediaHidden && !selecting) {
        e.preventDefault();
        onPreviewOutput(selectedItem, items, lookup?.job ?? null);
      } else if ((e.key === "f" || e.key === "F") && selectedItem) {
        e.preventDefault();
        void handleToggleFavorite(selectedItem);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    lightboxOpen,
    selecting,
    items,
    selectedKey,
    selectedItem,
    mediaHidden,
    onPreviewOutput,
    lookup,
    handleToggleFavorite,
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const rangeStart = total === 0 ? 0 : paginationMode === "paged" ? currentPage * pageSize + 1 : 1;
  const rangeEnd = paginationMode === "paged" ? currentPage * pageSize + items.length : items.length;
  const remaining = Math.max(0, total - items.length);

  async function handleLoadMore() {
    if (loadingMore || !hasMore) return;
    const reqId = ++listReqIdRef.current;
    setLoadingMore(true);
    try {
      const res = await client.listLibraryItems({
        q: filters.q,
        kind: filters.kind,
        favoriteOnly: filters.favoriteOnly,
        workflowId: filters.workflowId || undefined,
        subfolder: filters.subfolder || undefined,
        dateFrom: dateFromForPreset(filters.datePreset),
        sort: filters.sort,
        limit: pageSize,
        offset: items.length,
      });
      if (reqId !== listReqIdRef.current) return;
      setTotal(res.total);
      setHasMore(res.has_more);
      setItems((prev) => {
        const seen = new Set(prev.map(keyOf));
        return [...prev, ...res.items.filter((o) => !seen.has(keyOf(o)))];
      });
    } catch {
      /* ignore */
    } finally {
      if (reqId === listReqIdRef.current) setLoadingMore(false);
    }
  }

  function goToPage(nextPage: number) {
    const clamped = Math.max(0, Math.min(nextPage, totalPages - 1));
    if (clamped === page) return;
    setSelectedMulti(new Set());
    lastAnchorKeyRef.current = null;
    setPage(clamped);
    scrollRef.current?.scrollTo({ top: 0 });
  }

  async function useAsInput(o: OutputFile, e?: React.MouseEvent) {
    e?.stopPropagation();
    if (!onUseAsInput) return;
    try {
      const blob = await (await fetch(o.url)).blob();
      await onUseAsInput(new File([blob], o.filename, { type: blob.type }), o.remote_url ?? undefined);
    } catch {
      /* parent surfaces errors */
    }
  }

  async function removeOne(o: OutputFile, e?: React.MouseEvent) {
    e?.stopPropagation();
    const k = keyOf(o);
    const msg = o.is_favorite
      ? format(t.libraryDeleteFavoritesConfirm, 1)
      : `Delete ${o.filename}?`;
    if (!window.confirm(msg)) return;
    setBusyDeleteKey(k);
    try {
      await onDelete(o);
      jobCacheRef.current.delete(k);
      setItems((prev) => prev.filter((item) => keyOf(item) !== k));
      setTotal((n) => Math.max(0, n - 1));
      onChanged?.();
    } catch {
      /* parent surfaces errors */
    } finally {
      setBusyDeleteKey(null);
    }
  }

  function handleMultiClick(o: LibraryItem, e: React.MouseEvent) {
    const k = keyOf(o);
    if (e.shiftKey && lastAnchorKeyRef.current) {
      const aIdx = items.findIndex((it) => keyOf(it) === lastAnchorKeyRef.current);
      const bIdx = items.findIndex((it) => keyOf(it) === k);
      if (aIdx !== -1 && bIdx !== -1) {
        const [lo, hi] = aIdx <= bIdx ? [aIdx, bIdx] : [bIdx, aIdx];
        setSelectedMulti((prev) => {
          const next = new Set(prev);
          for (let i = lo; i <= hi; i++) next.add(keyOf(items[i]));
          return next;
        });
        return;
      }
    }
    setSelectedMulti((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
    lastAnchorKeyRef.current = k;
  }

  function exitSelect() {
    setSelecting(false);
    setSelectedMulti(new Set());
    lastAnchorKeyRef.current = null;
  }

  function toggleSelectAll() {
    setSelectedMulti((prev) =>
      prev.size === items.length ? new Set() : new Set(items.map(keyOf))
    );
  }

  async function batchFavoriteSelected(favorite: boolean) {
    const targets = items.filter((o) => selectedMulti.has(keyOf(o)));
    if (!targets.length) return;
    setBatchBusy(favorite ? "fav" : "unfav");
    try {
      await onBatchFavorite(targets, favorite);
      const targetKeys = new Set(targets.map(keyOf));
      setItems((prev) => {
        if (filters.favoriteOnly && !favorite) {
          return prev.filter((item) => !targetKeys.has(keyOf(item)));
        }
        return prev.map((item) =>
          targetKeys.has(keyOf(item)) ? { ...item, is_favorite: favorite } : item
        );
      });
      if (filters.favoriteOnly && !favorite) {
        setTotal((n) => Math.max(0, n - targets.length));
      }
    } finally {
      setBatchBusy(null);
    }
  }

  async function downloadSelected() {
    const targets = items.filter((o) => selectedMulti.has(keyOf(o)));
    if (!targets.length) return;
    setBatchBusy("download");
    try {
      for (const o of targets) {
        const a = document.createElement("a");
        a.href = o.url;
        a.download = o.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        await new Promise((r) => setTimeout(r, 250));
      }
    } finally {
      setBatchBusy(null);
    }
  }

  async function removeSelected() {
    const targets = items.filter((o) => selectedMulti.has(keyOf(o)));
    if (!targets.length) return;
    const favCount = targets.filter((o) => o.is_favorite).length;
    const msg =
      favCount > 0
        ? format(t.libraryDeleteFavoritesConfirm, favCount)
        : `Delete ${targets.length} output${targets.length > 1 ? "s" : ""}?`;
    if (!window.confirm(msg)) return;
    setBatchBusy("delete");
    try {
      for (const o of targets) {
        try {
          await onDelete(o);
          jobCacheRef.current.delete(keyOf(o));
        } catch {
          /* keep going */
        }
      }
      onChanged?.();
      exitSelect();
      await fetchPage(paginationMode === "paged" ? currentPage : 0, false);
    } finally {
      setBatchBusy(null);
    }
  }

  const refreshInspectorLookup = useCallback(async () => {
    if (!selectedItem) return;
    const k = keyOf(selectedItem);
    jobCacheRef.current.delete(k);
    const reqId = ++jobReqIdRef.current;
    setLoadingJob(true);
    try {
      const res = await client.getOutputJob(selectedItem);
      if (reqId !== jobReqIdRef.current) return;
      jobCacheRef.current.set(k, res);
      setLookup(res);
    } catch {
      if (reqId === jobReqIdRef.current) setLookup({ source: "none", job: null });
    } finally {
      if (reqId === jobReqIdRef.current) setLoadingJob(false);
    }
  }, [client, selectedItem]);

  const hasActiveFilters =
    filters.q.trim() !== "" ||
    filters.kind !== "all" ||
    filters.favoriteOnly ||
    filters.workflowId !== "" ||
    filters.subfolder !== "" ||
    filters.datePreset !== "all";

  const selectedWorkflowLabel = useMemo(() => {
    if (!filters.workflowId) return "";
    if (filters.workflowId === "__none__") return t.libraryUnlinkedOutputs;
    const wf = facets?.workflows.find((w) => w.workflow_id === filters.workflowId);
    return wf?.workflow_name || filters.workflowId;
  }, [filters.workflowId, facets, t.libraryUnlinkedOutputs]);

  const canRefSelected =
    !!selectedItem &&
    canReference &&
    (referenceKinds ? !!referenceKinds[kindOf(selectedItem)] : !isVideoFile(selectedItem.filename));

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {/* Header */}
      <header className="flex flex-wrap items-center gap-3 border-b border-border bg-panel/70 px-5 py-3 backdrop-blur-md">
        <div className="relative min-w-[220px] flex-1 max-w-xl">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t.librarySearchPlaceholder}
            className="w-full rounded-lg border border-border bg-bg-elev py-1.5 pl-9 pr-8 text-[12px] text-text outline-none transition-all placeholder:text-faint hover:border-border-strong focus:border-accent/70 focus:shadow-[var(--shadow-glow)]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                onUpdateFilters({ q: "" });
              }}
              aria-label={t.cancel}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-faint transition-colors hover:text-text"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <select
          value={filters.sort}
          onChange={(e) => onUpdateFilters({ sort: e.target.value as LibrarySort })}
          aria-label="Sort"
          className="rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[12px] font-medium text-text outline-none transition-colors hover:border-border-strong focus:border-accent/70"
        >
          <option value="mtime_desc">{t.librarySortNewest}</option>
          <option value="mtime_asc">{t.librarySortOldest}</option>
          <option value="size_desc">{t.librarySortLargest}</option>
          <option value="name_asc">{t.librarySortName}</option>
          <option value="favorited_desc">{t.librarySortFavorites}</option>
        </select>

        <span
          className="rounded-md border border-border bg-bg-elev px-2 py-1 font-mono text-[11px] tabular-nums text-muted"
          title={total > 0 ? `${rangeStart}–${rangeEnd} / ${total}` : "0"}
        >
          {total > items.length ? `${rangeStart}–${rangeEnd}/${total}` : total}
        </span>

        <div className="ml-auto flex items-center gap-2">
          {onToggleMediaHidden && (
            <button
              type="button"
              onClick={onToggleMediaHidden}
              title={mediaHidden ? t.showOutputs : t.hideOutputs}
              aria-pressed={mediaHidden}
              className={`rounded-lg border p-2.5 transition-all duration-150 ${
                mediaHidden
                  ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_14px_rgb(124_92_255/0.18)]"
                  : "border-border bg-panel text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
              }`}
            >
              {mediaHidden ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          )}
          <button
            type="button"
            onClick={() => (selecting ? exitSelect() : setSelecting(true))}
            title={selecting ? t.exitSelection : t.selectMultiple}
            aria-pressed={selecting}
            className={`rounded-lg border p-2.5 transition-all duration-150 ${
              selecting
                ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_14px_rgb(124_92_255/0.18)]"
                : "border-border bg-panel text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
            }`}
          >
            <ListChecks size={17} />
          </button>
          <button
            type="button"
            onClick={toggleInspectorOpen}
            title={t.libraryInspectorToggle}
            aria-pressed={inspectorOpen}
            className={`rounded-lg border p-2.5 transition-all duration-150 ${
              inspectorOpen
                ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_14px_rgb(124_92_255/0.18)]"
                : "border-border bg-panel text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
            }`}
          >
            <PanelRight size={17} />
          </button>
          {onToggleHistory && (
            <button
              type="button"
              onClick={onToggleHistory}
              title={t.jobsHistory}
              aria-pressed={historyOpen}
              className={`relative rounded-lg border p-2.5 transition-all duration-150 ${
                historyOpen
                  ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_14px_rgb(124_92_255/0.18)]"
                  : "border-border bg-panel text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
              }`}
            >
              <History size={17} />
              {activeJobsCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[9px] font-bold text-white">
                  {activeJobsCount}
                </span>
              )}
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title={t.settings}
              aria-pressed={settingsOpen}
              className={`rounded-lg border p-2.5 transition-all duration-150 ${
                settingsOpen
                  ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_14px_rgb(124_92_255/0.18)]"
                  : "border-border bg-panel text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
              }`}
            >
              <Settings size={17} />
            </button>
          )}
        </div>
      </header>

      {/* Active jobs & batches bar remains visible in Outputs mode */}
      {activeJobsBar}

      {/* Active Filter Chips */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/70 bg-bg-elev/60 px-5 py-2 text-[11px]">
          {filters.q.trim() && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                onUpdateFilters({ q: "" });
              }}
              className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-accent-hover hover:bg-accent/20"
            >
              <span>“{filters.q.trim()}”</span>
              <X size={11} />
            </button>
          )}
          {filters.favoriteOnly && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ favoriteOnly: false })}
              className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-amber-300 hover:bg-amber-400/20"
            >
              <Star size={10} className="fill-current" />
              <span>{t.libraryFavorites}</span>
              <X size={11} />
            </button>
          )}
          {filters.kind !== "all" && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ kind: "all" })}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2 py-0.5 text-text hover:border-border-strong"
            >
              <span>{t[`filter_${filters.kind}`]}</span>
              <X size={11} />
            </button>
          )}
          {filters.datePreset !== "all" && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ datePreset: "all" })}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2 py-0.5 text-text hover:border-border-strong"
            >
              <span>
                {filters.datePreset === "today"
                  ? t.libraryDateToday
                  : filters.datePreset === "7d"
                  ? t.libraryDate7d
                  : t.libraryDate30d}
              </span>
              <X size={11} />
            </button>
          )}
          {filters.workflowId && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ workflowId: "" })}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2 py-0.5 text-text hover:border-border-strong"
            >
              <span>{selectedWorkflowLabel}</span>
              <X size={11} />
            </button>
          )}
          {filters.subfolder && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ subfolder: "" })}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-panel px-2 py-0.5 font-mono text-[10px] text-text hover:border-border-strong"
            >
              <span>{filters.subfolder === "__root__" ? t.libraryRootFolder : filters.subfolder}</span>
              <X size={11} />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchInput("");
              onClearFilters();
            }}
            className="ml-auto rounded-md border border-border px-2 py-0.5 text-[10px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text"
          >
            {t.libraryClearFilters}
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left: Grid + Pagination + Bulk Bar */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-5">
            {mediaHidden && items.length > 0 && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-border bg-panel/60 px-3 py-2 text-[11px] text-muted">
                <span className="flex items-center gap-1.5">
                  <EyeOff size={13} className="text-accent" />
                  {t.outputsHiddenNotice}
                </span>
                {onToggleMediaHidden && (
                  <button
                    type="button"
                    onClick={onToggleMediaHidden}
                    className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[10px] font-medium text-text transition-colors hover:border-accent/50 hover:text-accent"
                  >
                    <Eye size={11} />
                    {t.showOutputs}
                  </button>
                )}
              </div>
            )}

            {loading && items.length === 0 && (
              <div className="flex items-center justify-center gap-2 py-20 text-[12px] text-muted">
                <Loader2 size={15} className="animate-spin text-accent" />
                {t.loadingMore}
              </div>
            )}

            {!loading && items.length === 0 && (
              <div className="mx-auto mt-10 max-w-md rounded-xl border border-dashed border-border-strong bg-panel/40 p-8 text-center">
                <Images size={24} className="mx-auto mb-2 text-faint" />
                <div className="text-[13px] text-muted">
                  {hasActiveFilters ? t.libraryNoResults : t.outputsEmptyLib}
                </div>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      onClearFilters();
                    }}
                    className="mt-3 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-[11px] font-medium text-accent transition-colors hover:bg-accent/20"
                  >
                    {t.libraryClearFilters}
                  </button>
                )}
              </div>
            )}

            <div
              className={clsx(
                "grid gap-3",
                inspectorOpen
                  ? "grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
                  : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5",
                loading && "opacity-60 transition-opacity"
              )}
            >
              {items.map((o) => {
                const k = keyOf(o);
                const isMulti = selectedMulti.has(k);
                const isActive = !selecting && selectedKey === k;
                const canRef =
                  canReference &&
                  (referenceKinds ? !!referenceKinds[kindOf(o)] : !isVideoFile(o.filename));

                return (
                  <div
                    key={k}
                    className={clsx(
                      "group relative aspect-video overflow-hidden rounded-xl border bg-bg transition-all duration-150",
                      isMulti || isActive
                        ? "border-accent ring-1 ring-accent shadow-[0_0_16px_rgb(124_92_255/0.25)]"
                        : "border-border hover:border-border-strong hover:shadow-[var(--shadow-panel)]"
                    )}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        if (selecting) {
                          handleMultiClick(o, e);
                        } else {
                          setSelectedKey(k);
                        }
                      }}
                      onDoubleClick={() => {
                        if (!selecting && !mediaHidden) {
                          onPreviewOutput(o, items, isActive ? (lookup?.job ?? null) : null);
                        }
                      }}
                      className={clsx(
                        "block h-full w-full",
                        mediaHidden && !selecting ? "cursor-default" : "cursor-pointer"
                      )}
                    >
                      {mediaHidden ? (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-muted">
                          <EyeOff size={18} className="text-faint" />
                          <span className="w-full truncate text-center font-mono text-[10px] text-faint">
                            {o.filename}
                          </span>
                        </div>
                      ) : (
                        <OutputThumb
                          output={o}
                          showPlayOverlay={!selecting}
                          imgClassName="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                        />
                      )}
                    </button>

                    {/* Top-left selection badge in multi-select mode */}
                    {selecting && (
                      <span
                        className={clsx(
                          "pointer-events-none absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded-full border transition-colors",
                          isMulti
                            ? "border-accent bg-accent text-white shadow-[0_0_8px_rgb(124_92_255/0.5)]"
                            : "border-white/60 bg-black/55"
                        )}
                      >
                        {isMulti && <Check size={11} />}
                      </span>
                    )}

                    {/* Top-right favorite star button */}
                    <button
                      type="button"
                      onClick={(e) => void handleToggleFavorite(o, e)}
                      disabled={busyFavKey === k}
                      title={o.is_favorite ? t.libraryFavoriteRemove : t.libraryFavoriteAdd}
                      aria-label={o.is_favorite ? t.libraryFavoriteRemove : t.libraryFavoriteAdd}
                      aria-pressed={o.is_favorite}
                      className={clsx(
                        "absolute right-2 top-2 z-10 rounded-full p-1.5 backdrop-blur-sm transition-all",
                        o.is_favorite
                          ? "bg-black/65 text-amber-400 opacity-100 hover:bg-black/80"
                          : "bg-black/55 text-white/75 opacity-0 hover:text-amber-300 group-hover:opacity-100 focus-visible:opacity-100"
                      )}
                    >
                      <Star size={12} className={o.is_favorite ? "fill-amber-400 text-amber-400" : ""} />
                    </button>

                    {/* Bottom hover action bar */}
                    {!selecting && (
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 pb-1.5 pt-6 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="shrink-0 font-mono text-[9px] text-white/80">
                            {fmtSize(o.size)}
                          </span>
                          {o.workflow_name && (
                            <span className="truncate rounded bg-black/55 px-1.5 py-0.5 text-[9px] text-white/85">
                              {o.workflow_name}
                            </span>
                          )}
                        </div>
                        <span className="flex shrink-0 gap-1">
                          {canRef && (
                            <button
                              type="button"
                              onClick={(e) => void useAsInput(o, e)}
                              className="pointer-events-auto rounded-md bg-black/65 p-1 text-white/85 backdrop-blur-sm transition-colors hover:text-accent"
                              title={t.useAsInput}
                            >
                              <ImageDown size={12} />
                            </button>
                          )}
                          {!mediaHidden && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onPreviewOutput(o, items, isActive ? (lookup?.job ?? null) : null);
                              }}
                              className="pointer-events-auto rounded-md bg-black/65 p-1 text-white/85 backdrop-blur-sm transition-colors hover:text-white"
                              title={t.libraryOpenFullscreen}
                            >
                              <Maximize2 size={12} />
                            </button>
                          )}
                          <a
                            href={o.url}
                            download={o.filename}
                            onClick={(e) => e.stopPropagation()}
                            className="pointer-events-auto rounded-md bg-black/65 p-1 text-white/85 backdrop-blur-sm transition-colors hover:text-white"
                            title={t.download}
                          >
                            <Download size={12} />
                          </a>
                          <button
                            type="button"
                            onClick={(e) => void removeOne(o, e)}
                            disabled={busyDeleteKey === k}
                            className="pointer-events-auto rounded-md bg-black/65 p-1 text-white/85 backdrop-blur-sm transition-colors hover:text-danger disabled:opacity-40"
                            title={t.delete}
                          >
                            <Trash2 size={12} />
                          </button>
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {paginationMode === "continuous" && hasMore && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                  className="flex w-full max-w-sm items-center justify-center gap-2 rounded-lg border border-border bg-panel px-4 py-2 text-[12px] font-semibold text-muted transition-colors hover:border-accent/60 hover:bg-panel-hover hover:text-text disabled:opacity-50"
                >
                  {loadingMore && <Loader2 size={13} className="animate-spin" />}
                  {loadingMore ? t.loadingMore : format(t.loadMore, remaining)}
                </button>
              </div>
            )}
          </div>

          {/* Paged navigation bar */}
          {paginationMode === "paged" && total > pageSize && (
            <div className="flex items-center justify-between gap-2 border-t border-border bg-panel/60 px-5 py-2 text-[11px] text-muted">
              <button
                type="button"
                disabled={currentPage <= 0 || loading}
                onClick={() => goToPage(currentPage - 1)}
                className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1 font-medium transition-colors hover:border-border-strong hover:text-text disabled:opacity-40"
              >
                <ChevronLeft size={12} />
                {t.prevPage}
              </button>
              <span className="font-mono text-[10px] tabular-nums">
                {format(t.pageOf, currentPage + 1, totalPages)}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages - 1 || loading}
                onClick={() => goToPage(currentPage + 1)}
                className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1 font-medium transition-colors hover:border-border-strong hover:text-text disabled:opacity-40"
              >
                {t.nextPage}
                <ChevronRight size={12} />
              </button>
            </div>
          )}

          {/* Multi-select bulk bar */}
          {selecting && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-panel/80 px-5 py-2.5 backdrop-blur-md">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="rounded-lg border border-border px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-accent/50 hover:text-text"
                >
                  {selectedMulti.size === items.length && items.length > 0 ? t.deselectAll : t.selectAll}
                </button>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-muted">
                  {selectedMulti.size}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void batchFavoriteSelected(true)}
                  disabled={selectedMulti.size === 0 || batchBusy !== null}
                  className="flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 transition-colors hover:bg-amber-400/25 disabled:opacity-40"
                >
                  <Star size={11} className="fill-current" />
                  {batchBusy === "fav" ? "…" : t.libraryBatchFavorite}
                </button>
                <button
                  type="button"
                  onClick={() => void batchFavoriteSelected(false)}
                  disabled={selectedMulti.size === 0 || batchBusy !== null}
                  className="flex items-center gap-1 rounded-lg border border-border bg-bg-elev px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-40"
                >
                  <Star size={11} />
                  {batchBusy === "unfav" ? "…" : t.libraryBatchUnfavorite}
                </button>
                <button
                  type="button"
                  onClick={() => void downloadSelected()}
                  disabled={selectedMulti.size === 0 || batchBusy !== null}
                  className="flex items-center gap-1 rounded-lg border border-accent/40 bg-accent/15 px-2.5 py-1 text-[11px] font-semibold text-accent transition-colors hover:bg-accent/25 disabled:opacity-40"
                >
                  <Download size={11} />
                  {batchBusy === "download" ? "…" : t.download}
                </button>
                <button
                  type="button"
                  onClick={exitSelect}
                  className="rounded-lg border border-border px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-border-strong hover:text-text"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  onClick={() => void removeSelected()}
                  disabled={selectedMulti.size === 0 || batchBusy !== null}
                  className="flex items-center gap-1 rounded-lg border border-danger/40 bg-danger/15 px-2.5 py-1 text-[11px] font-semibold text-danger transition-colors hover:bg-danger/25 disabled:opacity-40"
                >
                  <Trash2 size={11} />
                  {batchBusy === "delete" ? "…" : t.delete}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Docked Metadata Inspector */}
        {inspectorOpen && (
          <div className="hidden w-[390px] shrink-0 flex-col border-l border-border bg-bg/90 lg:flex xl:w-[420px]">
            {selectedItem ? (
              <>
                <div className="flex items-center gap-1.5 border-b border-border bg-panel/70 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-text" title={selectedItem.filename}>
                    {selectedItem.filename}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleToggleFavorite(selectedItem)}
                    disabled={busyFavKey === keyOf(selectedItem)}
                    title={selectedItem.is_favorite ? t.libraryFavoriteRemove : t.libraryFavoriteAdd}
                    aria-pressed={selectedItem.is_favorite}
                    className={clsx(
                      "rounded-md border p-1.5 transition-colors disabled:opacity-40",
                      selectedItem.is_favorite
                        ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                        : "border-border bg-bg-elev text-muted hover:border-amber-400/40 hover:text-amber-300"
                    )}
                  >
                    <Star size={13} className={selectedItem.is_favorite ? "fill-amber-400 text-amber-400" : ""} />
                  </button>
                  {!mediaHidden && (
                    <button
                      type="button"
                      onClick={() => onPreviewOutput(selectedItem, items, lookup?.job ?? null)}
                      title={t.libraryOpenFullscreen}
                      className="rounded-md border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-text"
                    >
                      <Maximize2 size={13} />
                    </button>
                  )}
                  {canRefSelected && (
                    <button
                      type="button"
                      onClick={() => void useAsInput(selectedItem)}
                      title={t.useAsInput}
                      className="rounded-md border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-accent"
                    >
                      <ImageDown size={13} />
                    </button>
                  )}
                  <a
                    href={selectedItem.url}
                    download={selectedItem.filename}
                    title={t.download}
                    className="rounded-md border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-text"
                  >
                    <Download size={13} />
                  </a>
                  <button
                    type="button"
                    onClick={() => void removeOne(selectedItem)}
                    disabled={busyDeleteKey === keyOf(selectedItem)}
                    title={t.delete}
                    className="rounded-md border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-danger/50 hover:text-danger disabled:opacity-40"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-hidden [&>aside]:h-full [&>aside]:max-h-none [&>aside]:w-full [&>aside]:border-l-0 [&>aside]:border-t-0">
                  <JobInspectorPanel
                    client={client}
                    currentOutput={selectedItem}
                    dims={null}
                    lookup={lookup}
                    loading={loadingJob}
                    inputExistence={inputExistence}
                    canUsePrompt={canUsePrompt}
                    onClosePanel={toggleInspectorOpen}
                    onNavigateOutput={(out) => {
                      const k = keyOf(out);
                      if (items.some((it) => keyOf(it) === k)) {
                        setSelectedKey(k);
                      } else if (!mediaHidden) {
                        onPreviewOutput(out, [out], lookup?.job ?? null);
                      }
                    }}
                    onImportJob={onImportJob}
                    onUsePromptOnly={onUsePromptOnly}
                    onCancelJob={
                      onCancelJob
                        ? async (jobId) => {
                            await onCancelJob(jobId);
                            await refreshInspectorLookup();
                          }
                        : undefined
                    }
                    onDeleteJob={
                      onDeleteJob
                        ? async (jobId) => {
                            await onDeleteJob(jobId);
                            await refreshInspectorLookup();
                          }
                        : undefined
                    }
                    onOpenInHistory={onOpenInHistory}
                  />
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-[12px] text-muted">
                <Images size={26} className="mb-2 text-faint" />
                <p className="max-w-[240px] leading-relaxed">{t.librarySelectHint}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
