import clsx from "clsx";
import {
  Calendar,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Columns3,
  Download,
  Eye,
  EyeOff,
  Filter,
  FolderHeart,
  FolderMinus,
  FolderOpen,
  FolderUp,
  History,
  ImageDown,
  Images,
  LayoutGrid,
  Layers,
  ListChecks,
  Loader2,
  Maximize2,
  PanelRight,
  Pencil,
  PlayCircle,
  Scissors,
  Search,
  Settings,
  Star,
  Tag,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  BatchNotesMode,
  ForgeHubClient,
  JobRecord,
  LibraryFacetsResponse,
  LibraryItem,
  LibrarySort,
  LibraryTimelineResponse,
  OutputFile,
  OutputJobLookup,
} from "../api";
import { format, useT, type Translations } from "../i18n";
import {
  formatDateRangeLabel,
  getBrowserTzOffsetMinutes,
  monthRangeYmd,
  parseSearchDateQuery,
  resolveEffectiveDateRange,
  toLocalYmd,
} from "../utils/libraryDates";
import {
  formatMediaDuration,
  formatMediaDurationTitle,
  formatResolution,
} from "../utils/mediaFormat";
import BatchAnnotationsPanel from "./BatchAnnotationsPanel";
import DateTimelineBar from "./DateTimelineBar";
import JobInspectorPanel from "./JobInspectorPanel";
import type { LibraryFilters } from "./LibrarySidebar";
import MediaAnnotationsCard from "./MediaAnnotationsCard";
import MediaContextMenu from "./MediaContextMenu";
import OutputCompareModal from "./OutputCompareModal";
import type { GalleryPaginationMode } from "./OutputsGallery";
import OutputThumb, { isAudioFile, isVideoFile } from "./OutputThumb";

type LibraryLayout = "grid" | "masonry";
type LibraryDensity = "sm" | "md" | "lg";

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
  onSaveAnnotations: (o: LibraryItem, patch: { notes?: string; tags?: string[] }) => Promise<LibraryItem | null>;
  onBatchAnnotations: (
    items: OutputFile[],
    opts: {
      addTags?: string[];
      removeTags?: string[];
      addCollectionIds?: string[];
      removeCollectionIds?: string[];
      notesMode?: BatchNotesMode;
      notes?: string;
    }
  ) => Promise<void>;
  onToggleCollectionItem: (o: LibraryItem, collectionId: string, add: boolean) => Promise<void>;
  onCreateAndAddCollection: (o: LibraryItem, name: string) => Promise<void>;
  onCreateAndAddBatchCollection: (items: OutputFile[], name: string) => Promise<string | null>;
  onBatchRemoveFromCollection: (items: OutputFile[], collectionId: string) => Promise<void>;
  onDelete: (o: OutputFile) => Promise<void>;
  onDeleteJob?: (jobId: string) => Promise<void>;
  onCancelJob?: (jobId: string) => Promise<void>;
  onOpenInHistory?: (jobId?: string) => void;
  onRevealInFolder?: (o: OutputFile) => void;
  onRenameOutput?: (o: LibraryItem, newName: string) => Promise<LibraryItem | null>;
  onOpenExport?: (items: OutputFile[]) => void;
  editorSourceKeys?: Set<string>;
  onAddVideosToEditor?: (videos: OutputFile[]) => void;
  onEditVideos?: (videos: OutputFile[]) => void;
  onUseAudioInEditor?: (audio: OutputFile) => void;
  onRestoreEditorProject?: (o: OutputFile) => void | Promise<void>;
  onNotify?: (msg: string) => void;
  onChanged?: () => void;
  activeJobsBar?: React.ReactNode;
}

const INSPECTOR_OPEN_KEY = "forgehub.libraryInspectorOpen";
const LAYOUT_KEY = "forgehub.libraryLayout";
const DENSITY_KEY = "forgehub.libraryDensity";
const GROUP_DATE_KEY = "forgehub.libraryGroupByDate";
const HOVER_PREVIEW_KEY = "forgehub.libraryHoverPreview";

function loadBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw !== "0";
  } catch {
    return fallback;
  }
}

function loadLayoutPref(): LibraryLayout {
  try {
    return localStorage.getItem(LAYOUT_KEY) === "masonry" ? "masonry" : "grid";
  } catch {
    return "grid";
  }
}

function loadDensityPref(): LibraryDensity {
  try {
    const raw = localStorage.getItem(DENSITY_KEY);
    return raw === "sm" || raw === "lg" ? raw : "md";
  } catch {
    return "md";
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

interface DateBucketSection {
  key: string;
  label: string;
  items: LibraryItem[];
  rangeFromYmd: string;
  rangeToYmd: string;
}

function bucketItemsByDate(
  items: LibraryItem[],
  t: Translations,
  granularity: "auto" | "day" = "auto"
): DateBucketSection[] {
  const now = new Date();
  const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayStart = todayDate.getTime();
  const yesterdayDate = new Date(todayStart - 86400_000);
  const yesterdayStart = yesterdayDate.getTime();
  const weekDate = new Date(todayStart - 6 * 86400_000);
  const weekStart = weekDate.getTime();
  const monthDate = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthStart = monthDate.getTime();

  const todayYmd = toLocalYmd(todayDate);
  const yesterdayYmd = toLocalYmd(yesterdayDate);
  const weekStartYmd = toLocalYmd(weekDate);
  const weekEndYmd = toLocalYmd(new Date(yesterdayStart - 86400_000));
  const monthStartYmd = toLocalYmd(monthDate);
  const monthEndYmd = toLocalYmd(new Date(weekStart - 86400_000));

  const buckets: Map<string, { label: string; items: LibraryItem[]; rangeFromYmd: string; rangeToYmd: string }> =
    new Map();
  const monthFmt = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
  const dayFmt = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  for (const item of items) {
    const ms = (item.mtime ?? 0) * 1000;
    const d = new Date(ms || 0);
    let key: string;
    let label: string;
    let rangeFromYmd: string;
    let rangeToYmd: string;

    if (granularity === "day") {
      const ymd = toLocalYmd(d);
      key = `day:${ymd}`;
      if (ms >= todayStart) {
        label = t.libraryDateGroupToday;
      } else if (ms >= yesterdayStart) {
        label = t.libraryDateGroupYesterday;
      } else {
        label = dayFmt.format(d);
      }
      rangeFromYmd = ymd;
      rangeToYmd = ymd;
    } else if (ms >= todayStart) {
      key = "today";
      label = t.libraryDateGroupToday;
      rangeFromYmd = todayYmd;
      rangeToYmd = todayYmd;
    } else if (ms >= yesterdayStart) {
      key = "yesterday";
      label = t.libraryDateGroupYesterday;
      rangeFromYmd = yesterdayYmd;
      rangeToYmd = yesterdayYmd;
    } else if (ms >= weekStart) {
      key = "week";
      label = t.libraryDateGroupThisWeek;
      rangeFromYmd = weekStartYmd;
      rangeToYmd = weekEndYmd >= weekStartYmd ? weekEndYmd : weekStartYmd;
    } else if (ms >= monthStart) {
      key = "month";
      label = t.libraryDateGroupThisMonth;
      rangeFromYmd = monthStartYmd;
      rangeToYmd = monthEndYmd >= monthStartYmd ? monthEndYmd : monthStartYmd;
    } else {
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      key = ym;
      label = monthFmt.format(d);
      const mr = monthRangeYmd(ym);
      rangeFromYmd = mr.from;
      rangeToYmd = mr.to;
    }

    let entry = buckets.get(key);
    if (!entry) {
      entry = { label, items: [], rangeFromYmd, rangeToYmd };
      buckets.set(key, entry);
    }
    entry.items.push(item);
  }

  return Array.from(buckets.entries()).map(([key, v]) => ({
    key,
    label: v.label,
    items: v.items,
    rangeFromYmd: v.rangeFromYmd,
    rangeToYmd: v.rangeToYmd,
  }));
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
  onSaveAnnotations,
  onBatchAnnotations,
  onToggleCollectionItem,
  onCreateAndAddCollection,
  onCreateAndAddBatchCollection,
  onBatchRemoveFromCollection,
  onDelete,
  onDeleteJob,
  onCancelJob,
  onOpenInHistory,
  onRevealInFolder,
  onRenameOutput,
  onOpenExport,
  editorSourceKeys,
  onAddVideosToEditor,
  onEditVideos,
  onUseAudioInEditor,
  onRestoreEditorProject,
  onNotify,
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
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() => loadBoolPref(INSPECTOR_OPEN_KEY, true));
  const [layout, setLayoutState] = useState<LibraryLayout>(loadLayoutPref);
  const [density, setDensityState] = useState<LibraryDensity>(loadDensityPref);
  const [groupByDate, setGroupByDateState] = useState<boolean>(() => loadBoolPref(GROUP_DATE_KEY, false));
  const [hoverPreview, setHoverPreviewState] = useState<boolean>(() => loadBoolPref(HOVER_PREVIEW_KEY, true));

  const [hoveredVideoKey, setHoveredVideoKey] = useState<string | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  const [selecting, setSelecting] = useState(false);
  const [selectedMulti, setSelectedMulti] = useState<Set<string>>(new Set());
  const lastAnchorKeyRef = useRef<string | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [comparePair, setComparePair] = useState<[LibraryItem, LibraryItem] | null>(null);
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState("");
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: LibraryItem;
    isBatch: boolean;
  } | null>(null);
  const [contextLookup, setContextLookup] = useState<OutputJobLookup | null>(null);
  const [contextLoadingLookup, setContextLoadingLookup] = useState(false);
  const ctxReqIdRef = useRef(0);

  const [marqueeBox, setMarqueeBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const gridWrapRef = useRef<HTMLDivElement | null>(null);
  const suppressNextClickRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  const [busyDeleteKey, setBusyDeleteKey] = useState<string | null>(null);
  const [busyFavKey, setBusyFavKey] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState<"fav" | "unfav" | "col" | "download" | "delete" | null>(null);

  const [lookup, setLookup] = useState<OutputJobLookup | null>(null);
  const [loadingJob, setLoadingJob] = useState(false);
  const [inputExistence, setInputExistence] = useState<Record<string, boolean>>({});
  const jobCacheRef = useRef<Map<string, OutputJobLookup>>(new Map());
  const jobReqIdRef = useRef(0);
  const inputReqIdRef = useRef(0);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const listReqIdRef = useRef(0);

  const parsedSearch = useMemo(() => parseSearchDateQuery(filters.q), [filters.q]);
  const effectiveDate = useMemo(
    () => resolveEffectiveDateRange(filters, parsedSearch),
    [filters, parsedSearch]
  );

  const [timeline, setTimeline] = useState<LibraryTimelineResponse | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const timelineReqIdRef = useRef(0);
  const [collapsedDateGroups, setCollapsedDateGroups] = useState<Set<string>>(new Set());

  const setLayout = (next: LibraryLayout) => {
    setLayoutState(next);
    try {
      localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      /* ignore */
    }
  };

  const setDensity = (next: LibraryDensity) => {
    setDensityState(next);
    try {
      localStorage.setItem(DENSITY_KEY, next);
    } catch {
      /* ignore */
    }
  };

  const toggleGroupByDate = () => {
    setGroupByDateState((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(GROUP_DATE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const toggleHoverPreview = () => {
    setHoverPreviewState((prev) => {
      const next = !prev;
      if (!next) {
        if (hoverTimerRef.current !== null) {
          window.clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = null;
        }
        setHoveredVideoKey(null);
      }
      try {
        localStorage.setItem(HOVER_PREVIEW_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      dragCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    setSearchInput(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchInput === filters.q) return;
    const timer = window.setTimeout(() => {
      onUpdateFilters({ q: searchInput });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters.q, onUpdateFilters]);

  useEffect(() => {
    setPage(0);
    setSelectedMulti(new Set());
    lastAnchorKeyRef.current = null;
  }, [
    filters.q,
    filters.kind,
    filters.favoriteOnly,
    filters.excludeFavorites,
    filters.workflowId,
    filters.subfolder,
    filters.tag,
    filters.collectionId,
    filters.datePreset,
    filters.dateFrom,
    filters.dateTo,
    filters.sort,
    paginationMode,
    pageSize,
  ]);

  useEffect(() => {
    setCollapsedDateGroups(new Set());
  }, [
    filters.datePreset,
    filters.dateFrom,
    filters.dateTo,
    parsedSearch.dateFromYmd,
    parsedSearch.dateToYmd,
  ]);

  useEffect(() => {
    if (!groupByDate) return;
    const reqId = ++timelineReqIdRef.current;
    setTimelineLoading(true);
    client
      .getLibraryTimeline({
        q: parsedSearch.textQuery,
        kind: filters.kind,
        favoriteOnly: filters.favoriteOnly,
        excludeFavorites: filters.excludeFavorites,
        workflowId: filters.workflowId || undefined,
        subfolder: filters.subfolder || undefined,
        tag: filters.tag || undefined,
        collectionId: filters.collectionId || undefined,
        tzOffsetMinutes: getBrowserTzOffsetMinutes(),
      })
      .then((res) => {
        if (reqId === timelineReqIdRef.current) setTimeline(res);
      })
      .catch(() => {
        /* ignore transient errors */
      })
      .finally(() => {
        if (reqId === timelineReqIdRef.current) setTimelineLoading(false);
      });
  }, [
    client,
    groupByDate,
    parsedSearch.textQuery,
    filters.kind,
    filters.favoriteOnly,
    filters.excludeFavorites,
    filters.workflowId,
    filters.subfolder,
    filters.tag,
    filters.collectionId,
    refreshToken,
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
          q: parsedSearch.textQuery,
          kind: filters.kind,
          favoriteOnly: filters.favoriteOnly,
          excludeFavorites: filters.excludeFavorites,
          workflowId: filters.workflowId || undefined,
          subfolder: filters.subfolder || undefined,
          tag: filters.tag || undefined,
          collectionId: filters.collectionId || undefined,
          dateFrom: effectiveDate.dateFromTs,
          dateTo: effectiveDate.dateToTs,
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
      parsedSearch.textQuery,
      filters.kind,
      filters.favoriteOnly,
      filters.excludeFavorites,
      filters.workflowId,
      filters.subfolder,
      filters.tag,
      filters.collectionId,
      effectiveDate.dateFromTs,
      effectiveDate.dateToTs,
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
            keyOf(item) === k ? { ...item, ...(updated ?? {}), is_favorite: nextFav } : item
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

  const selectAndScroll = useCallback((nextKey: string) => {
    setSelectedKey(nextKey);
    const container = scrollRef.current;
    if (!container) return;
    const target = Array.from(container.querySelectorAll<HTMLElement>("[data-library-card]")).find(
      (el) => el.dataset.libraryCard === nextKey
    );
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);

  const stepVertical = useCallback(
    (dir: -1 | 1) => {
      const container = scrollRef.current;
      if (!container || !selectedKey) return;
      const cards = Array.from(container.querySelectorAll<HTMLElement>("[data-library-card]"));
      const curEl = cards.find((el) => el.dataset.libraryCard === selectedKey);
      if (!curEl) return;
      const curRect = curEl.getBoundingClientRect();
      const curCx = curRect.left + curRect.width / 2;
      const curTop = curRect.top;

      let bestKey: string | null = null;
      let bestScore = Infinity;

      for (const el of cards) {
        const k = el.dataset.libraryCard;
        if (!k || k === selectedKey) continue;
        const r = el.getBoundingClientRect();
        if (dir === 1 && r.top <= curTop + 8) continue;
        if (dir === -1 && r.top >= curTop - 8) continue;
        const dy = dir === 1 ? r.top - curTop : curTop - r.top;
        const dx = Math.abs(r.left + r.width / 2 - curCx);
        const score = dx * 2 + dy;
        if (score < bestScore) {
          bestScore = score;
          bestKey = k;
        }
      }
      if (bestKey) selectAndScroll(bestKey);
    },
    [selectedKey, selectAndScroll]
  );

  useEffect(() => {
    if (!selecting || selectedMulti.size === 0) {
      setBatchModalOpen(false);
    }
  }, [selecting, selectedMulti.size]);

  const handleGridPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const container = scrollRef.current;
      const wrap = gridWrapRef.current;
      if (!container || !wrap) return;

      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-no-marquee], input, textarea, select, a")) return;

      const cRect = container.getBoundingClientRect();
      if (
        e.clientX > cRect.left + container.clientWidth ||
        e.clientY > cRect.top + container.clientHeight
      ) {
        return;
      }

      dragCleanupRef.current?.();

      const wRect0 = wrap.getBoundingClientRect();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const startX = startClientX - wRect0.left;
      const startY = startClientY - wRect0.top;
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      const baseSelection = additive ? new Set(selectedMulti) : new Set<string>();
      const wasSelecting = selecting;

      let curClientX = startClientX;
      let curClientY = startClientY;
      let active = false;
      let rafId = 0;

      const updateMarquee = () => {
        const wRect = wrap.getBoundingClientRect();
        const curX = Math.max(0, Math.min(wrap.scrollWidth, curClientX - wRect.left));
        const curY = Math.max(0, Math.min(wrap.scrollHeight, curClientY - wRect.top));
        const left = Math.min(startX, curX);
        const top = Math.min(startY, curY);
        const right = Math.max(startX, curX);
        const bottom = Math.max(startY, curY);

        setMarqueeBox({ left, top, width: right - left, height: bottom - top });

        const hits = new Set(baseSelection);
        const cards = wrap.querySelectorAll<HTMLElement>("[data-library-card]");
        cards.forEach((el) => {
          const k = el.dataset.libraryCard;
          if (!k) return;
          const cr = el.getBoundingClientRect();
          const cLeft = cr.left - wRect.left;
          const cTop = cr.top - wRect.top;
          const cRight = cr.right - wRect.left;
          const cBottom = cr.bottom - wRect.top;
          if (!(cRight < left || cLeft > right || cBottom < top || cTop > bottom)) {
            hits.add(k);
          }
        });
        setSelectedMulti(hits);
        if (hits.size > 0) setSelecting(true);
      };

      const stepAutoScroll = () => {
        if (!active) return;
        const rect = container.getBoundingClientRect();
        const edge = 40;
        let dy = 0;
        if (curClientY < rect.top + edge) {
          dy = -Math.ceil(((rect.top + edge - curClientY) / edge) * 12);
        } else if (curClientY > rect.bottom - edge) {
          dy = Math.ceil(((curClientY - (rect.bottom - edge)) / edge) * 12);
        }
        if (dy !== 0) {
          container.scrollTop += dy;
          updateMarquee();
        }
        rafId = window.requestAnimationFrame(stepAutoScroll);
      };

      const cleanup = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("keydown", onEsc, true);
        if (rafId) window.cancelAnimationFrame(rafId);
        dragCleanupRef.current = null;
      };

      const onMove = (ev: PointerEvent) => {
        curClientX = ev.clientX;
        curClientY = ev.clientY;
        if (!active) {
          if (Math.hypot(curClientX - startClientX, curClientY - startClientY) < 6) return;
          active = true;
          suppressNextClickRef.current = true;
          window.getSelection()?.removeAllRanges();
          rafId = window.requestAnimationFrame(stepAutoScroll);
        }
        updateMarquee();
      };

      const onUp = () => {
        cleanup();
        setMarqueeBox(null);
        if (active) {
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 0);
        }
      };

      const onEsc = (ev: KeyboardEvent) => {
        if (ev.key !== "Escape" || !active) return;
        ev.preventDefault();
        ev.stopPropagation();
        cleanup();
        setMarqueeBox(null);
        setSelectedMulti(baseSelection);
        setSelecting(wasSelecting);
        suppressNextClickRef.current = false;
      };

      dragCleanupRef.current = cleanup;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("keydown", onEsc, true);
    },
    [selectedMulti, selecting]
  );

  // Full 2D keyboard navigation in Library grid
  useEffect(() => {
    if (lightboxOpen || comparePair || contextMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (batchModalOpen) {
          e.preventDefault();
          setBatchModalOpen(false);
          return;
        }
        if (selecting) {
          e.preventDefault();
          setSelecting(false);
          setSelectedMulti(new Set());
          return;
        }
      }
      if (isEditableTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if ((e.key === "c" || e.key === "C") && selecting && selectedMulti.size === 2) {
        const pair = items.filter((it) => selectedMulti.has(keyOf(it)));
        if (pair.length === 2) {
          e.preventDefault();
          setComparePair([pair[0], pair[1]]);
          return;
        }
      }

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
        selectAndScroll(keyOf(items[nextIdx]));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        const nextIdx = idx < 0 ? 0 : Math.min(items.length - 1, idx + 1);
        selectAndScroll(keyOf(items[nextIdx]));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (idx < 0) selectAndScroll(keyOf(items[0]));
        else stepVertical(1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (idx < 0) selectAndScroll(keyOf(items[0]));
        else stepVertical(-1);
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
    comparePair,
    contextMenu,
    batchModalOpen,
    selecting,
    selectedMulti,
    items,
    selectedKey,
    selectedItem,
    mediaHidden,
    onPreviewOutput,
    lookup,
    handleToggleFavorite,
    selectAndScroll,
    stepVertical,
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
        q: parsedSearch.textQuery,
        kind: filters.kind,
        favoriteOnly: filters.favoriteOnly,
        excludeFavorites: filters.excludeFavorites,
        workflowId: filters.workflowId || undefined,
        subfolder: filters.subfolder || undefined,
        tag: filters.tag || undefined,
        collectionId: filters.collectionId || undefined,
        dateFrom: effectiveDate.dateFromTs,
        dateTo: effectiveDate.dateToTs,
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

  function handleCardClick(o: LibraryItem, e: React.MouseEvent) {
    if (suppressNextClickRef.current) return;
    const k = keyOf(o);
    if (selecting) {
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
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      setSelecting(true);
      setSelectedMulti(() => {
        const next = new Set<string>();
        if (selectedKey && selectedKey !== k) next.add(selectedKey);
        next.add(k);
        return next;
      });
      lastAnchorKeyRef.current = k;
      return;
    }

    if (e.shiftKey) {
      const anchor = selectedKey ?? lastAnchorKeyRef.current ?? k;
      const aIdx = items.findIndex((it) => keyOf(it) === anchor);
      const bIdx = items.findIndex((it) => keyOf(it) === k);
      setSelecting(true);
      if (aIdx !== -1 && bIdx !== -1) {
        const [lo, hi] = aIdx <= bIdx ? [aIdx, bIdx] : [bIdx, aIdx];
        const next = new Set<string>();
        for (let i = lo; i <= hi; i++) next.add(keyOf(items[i]));
        setSelectedMulti(next);
      } else {
        setSelectedMulti(new Set([k]));
      }
      lastAnchorKeyRef.current = k;
      return;
    }

    setSelectedKey(k);
    lastAnchorKeyRef.current = k;
  }

  function exitSelect() {
    setSelecting(false);
    setSelectedMulti(new Set());
    setBatchModalOpen(false);
    lastAnchorKeyRef.current = null;
  }

  function toggleSelectAll() {
    setSelectedMulti((prev) =>
      prev.size === items.length ? new Set() : new Set(items.map(keyOf))
    );
  }

  async function batchFavoriteSelected(favorite: boolean, explicitTargets?: OutputFile[]) {
    const targets = explicitTargets ?? items.filter((o) => selectedMulti.has(keyOf(o)));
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

  const handleBatchAnnotationsUpdate = useCallback(
    async (
      targets: OutputFile[],
      opts: {
        addTags?: string[];
        removeTags?: string[];
        addCollectionIds?: string[];
        removeCollectionIds?: string[];
        notesMode?: BatchNotesMode;
        notes?: string;
      }
    ) => {
      await onBatchAnnotations(targets, opts);
      const targetKeys = new Set(targets.map(keyOf));
      const addTags = opts.addTags ?? [];
      const remTags = new Set(opts.removeTags ?? []);
      const addCols = opts.addCollectionIds ?? [];
      const remCols = new Set(opts.removeCollectionIds ?? []);
      const cleanedNotes = (opts.notes ?? "").trim();

      setItems((prev) => {
        const nextList: LibraryItem[] = [];
        for (const it of prev) {
          if (!targetKeys.has(keyOf(it))) {
            nextList.push(it);
            continue;
          }
          let nextTags = (it.tags ?? []).filter((t) => !remTags.has(t));
          for (const tg of addTags) {
            if (!nextTags.includes(tg)) nextTags.push(tg);
          }
          nextTags = nextTags.sort();

          let nextCols = (it.collection_ids ?? []).filter((c) => !remCols.has(c));
          for (const cid of addCols) {
            if (!nextCols.includes(cid)) nextCols.push(cid);
          }

          let nextNotes = it.notes ?? "";
          if (opts.notesMode === "append" && cleanedNotes) {
            nextNotes = nextNotes.trim() ? `${nextNotes.trimEnd()}\n${cleanedNotes}` : cleanedNotes;
          } else if (opts.notesMode === "replace") {
            nextNotes = cleanedNotes;
          } else if (opts.notesMode === "clear") {
            nextNotes = "";
          }

          if (filters.tag && !nextTags.includes(filters.tag)) continue;
          if (filters.collectionId && !nextCols.includes(filters.collectionId)) continue;
          nextList.push({
            ...it,
            tags: nextTags,
            collection_ids: nextCols,
            notes: nextNotes,
          });
        }
        return nextList;
      });
    },
    [filters.collectionId, filters.tag, onBatchAnnotations]
  );

  const handleBatchCreateAndAddCollection = useCallback(
    async (targets: OutputFile[], name: string) => {
      const colId = await onCreateAndAddBatchCollection(targets, name);
      if (!colId) return;
      const targetKeys = new Set(targets.map(keyOf));
      setItems((prev) =>
        prev.map((it) => {
          if (!targetKeys.has(keyOf(it))) return it;
          const cols = it.collection_ids ?? [];
          return cols.includes(colId) ? it : { ...it, collection_ids: [...cols, colId] };
        })
      );
    },
    [onCreateAndAddBatchCollection]
  );

  async function batchRemoveFromActiveCollection() {
    if (!filters.collectionId) return;
    const targets = items.filter((o) => selectedMulti.has(keyOf(o)));
    if (!targets.length) return;
    setBatchBusy("col");
    try {
      await onBatchRemoveFromCollection(targets, filters.collectionId);
      const targetKeys = new Set(targets.map(keyOf));
      setItems((prev) => prev.filter((item) => !targetKeys.has(keyOf(item))));
      setTotal((n) => Math.max(0, n - targets.length));
      exitSelect();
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

  const handleCardSaveAnnotations = useCallback(
    async (o: LibraryItem, patch: { notes?: string; tags?: string[] }) => {
      const updated = await onSaveAnnotations(o, patch);
      if (!updated) return;
      const k = keyOf(o);
      setItems((prev) => {
        if (filters.tag && !(updated.tags ?? []).includes(filters.tag)) {
          return prev.filter((it) => keyOf(it) !== k);
        }
        return prev.map((it) => (keyOf(it) === k ? updated : it));
      });
    },
    [filters.tag, onSaveAnnotations]
  );

  const handleCardToggleCollection = useCallback(
    async (o: LibraryItem, collectionId: string, add: boolean) => {
      await onToggleCollectionItem(o, collectionId, add);
      const k = keyOf(o);
      setItems((prev) => {
        if (!add && filters.collectionId === collectionId) {
          return prev.filter((it) => keyOf(it) !== k);
        }
        return prev.map((it) => {
          if (keyOf(it) !== k) return it;
          const prevCols = it.collection_ids ?? [];
          const nextCols = add
            ? prevCols.includes(collectionId)
              ? prevCols
              : [...prevCols, collectionId]
            : prevCols.filter((c) => c !== collectionId);
          return { ...it, collection_ids: nextCols };
        });
      });
    },
    [filters.collectionId, onToggleCollectionItem]
  );

  const applyDateRange = useCallback(
    (fromYmd: string, toYmd: string) => {
      if (parsedSearch.matchedTokens.length > 0) {
        setSearchInput(parsedSearch.textQuery);
        onUpdateFilters({
          q: parsedSearch.textQuery,
          datePreset: fromYmd || toYmd ? "custom" : "all",
          dateFrom: fromYmd,
          dateTo: toYmd,
        });
      } else {
        onUpdateFilters({
          datePreset: fromYmd || toYmd ? "custom" : "all",
          dateFrom: fromYmd,
          dateTo: toYmd,
        });
      }
    },
    [onUpdateFilters, parsedSearch.matchedTokens.length, parsedSearch.textQuery]
  );

  const clearDateFilter = useCallback(() => {
    if (effectiveDate.source === "search") {
      setSearchInput(parsedSearch.textQuery);
      onUpdateFilters({
        q: parsedSearch.textQuery,
        datePreset: "all",
        dateFrom: "",
        dateTo: "",
      });
    } else {
      onUpdateFilters({
        datePreset: "all",
        dateFrom: "",
        dateTo: "",
      });
    }
  }, [effectiveDate.source, onUpdateFilters, parsedSearch.textQuery]);

  const toggleDateGroupCollapsed = useCallback((key: string) => {
    setCollapsedDateGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleSelectDateGroup = useCallback(
    (groupItems: LibraryItem[]) => {
      if (groupItems.length === 0) return;
      const groupKeys = groupItems.map(keyOf);
      if (!selecting) {
        setSelecting(true);
        setSelectedMulti(new Set(groupKeys));
        lastAnchorKeyRef.current = groupKeys[0] ?? null;
        return;
      }
      setSelectedMulti((prev) => {
        const next = new Set(prev);
        const allSelected = groupKeys.every((k) => next.has(k));
        if (allSelected) {
          for (const k of groupKeys) next.delete(k);
        } else {
          for (const k of groupKeys) next.add(k);
        }
        return next;
      });
    },
    [selecting]
  );

  const hasActiveFilters =
    filters.q.trim() !== "" ||
    filters.kind !== "all" ||
    filters.favoriteOnly ||
    filters.excludeFavorites ||
    filters.workflowId !== "" ||
    filters.subfolder !== "" ||
    filters.tag !== "" ||
    filters.collectionId !== "" ||
    effectiveDate.source !== "none";

  const selectedWorkflowLabel = useMemo(() => {
    if (!filters.workflowId) return "";
    if (filters.workflowId === "__none__") return t.libraryUnlinkedOutputs;
    const wf = facets?.workflows.find((w) => w.workflow_id === filters.workflowId);
    return wf?.workflow_name || filters.workflowId;
  }, [filters.workflowId, facets, t.libraryUnlinkedOutputs]);

  const selectedCollectionLabel = useMemo(() => {
    if (!filters.collectionId) return "";
    const col = facets?.collections.find((c) => c.collection_id === filters.collectionId);
    return col?.name || filters.collectionId;
  }, [filters.collectionId, facets]);

  const allTagsList = useMemo(() => (facets?.tags ?? []).map((x) => x.tag), [facets?.tags]);
  const collectionsList = facets?.collections ?? [];
  const selectedMultiItems = useMemo(
    () => items.filter((it) => selectedMulti.has(keyOf(it))),
    [items, selectedMulti]
  );
  const selectedVideoItems = useMemo(
    () => selectedMultiItems.filter((it) => isVideoFile(it.filename)),
    [selectedMultiItems]
  );
  const showBatchInInspector = inspectorOpen && selecting && selectedMultiItems.length > 0;

  const canRefSelected =
    !!selectedItem &&
    canReference &&
    (referenceKinds ? !!referenceKinds[kindOf(selectedItem)] : !isVideoFile(selectedItem.filename));

  const gridClass = useMemo(() => {
    if (layout === "masonry") {
      if (density === "sm") {
        return inspectorOpen
          ? "columns-2 sm:columns-3 lg:columns-3 2xl:columns-4 gap-3"
          : "columns-2 sm:columns-3 lg:columns-4 2xl:columns-5 gap-3";
      }
      if (density === "lg") {
        return inspectorOpen
          ? "columns-1 sm:columns-2 lg:columns-2 2xl:columns-2 gap-3"
          : "columns-1 sm:columns-2 lg:columns-2 2xl:columns-3 gap-3";
      }
      return inspectorOpen
        ? "columns-2 sm:columns-2 lg:columns-3 2xl:columns-4 gap-3"
        : "columns-2 sm:columns-3 lg:columns-3 2xl:columns-4 gap-3";
    }
    if (density === "sm") {
      return inspectorOpen
        ? "grid grid-cols-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3"
        : "grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6 gap-3";
    }
    if (density === "lg") {
      return inspectorOpen
        ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 2xl:grid-cols-3 gap-3"
        : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 2xl:grid-cols-3 gap-3";
    }
    return inspectorOpen
      ? "grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3"
      : "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3";
  }, [layout, density, inspectorOpen]);

  const sections = useMemo<DateBucketSection[]>(() => {
    if (!groupByDate) {
      return [{ key: "all", label: "", items, rangeFromYmd: "", rangeToYmd: "" }];
    }
    const granularity: "auto" | "day" =
      effectiveDate.spanDays !== undefined && effectiveDate.spanDays <= 45 ? "day" : "auto";
    return bucketItemsByDate(items, t, granularity);
  }, [groupByDate, items, t, effectiveDate.spanDays]);

  const openCardContextMenu = useCallback(
    (o: LibraryItem, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const k = keyOf(o);
      const isBatch = selecting && selectedMulti.has(k) && selectedMulti.size > 1;
      if (!selecting) setSelectedKey(k);
      setContextMenu({ x: e.clientX, y: e.clientY, item: o, isBatch });
      if (isBatch) {
        setContextLookup(null);
        setContextLoadingLookup(false);
        return;
      }
      const cached = jobCacheRef.current.get(k);
      if (cached) {
        setContextLookup(cached);
        setContextLoadingLookup(false);
        return;
      }
      const reqId = ++ctxReqIdRef.current;
      setContextLookup(null);
      setContextLoadingLookup(true);
      client
        .getOutputJob(o)
        .then((res) => {
          jobCacheRef.current.set(k, res);
          if (reqId === ctxReqIdRef.current) setContextLookup(res);
        })
        .catch(() => {
          if (reqId === ctxReqIdRef.current) setContextLookup({ source: "none", job: null });
        })
        .finally(() => {
          if (reqId === ctxReqIdRef.current) setContextLoadingLookup(false);
        });
    },
    [client, selecting, selectedMulti]
  );

  const renderCard = (o: LibraryItem) => {
    const k = keyOf(o);
    const isMulti = selectedMulti.has(k);
    const isActive = !selecting && selectedKey === k;
    const isVid = isVideoFile(o.filename);
    const isAud = isAudioFile(o.filename);
    const naturalMasonry = layout === "masonry" && !mediaHidden && !isVid && !isAud;
    const canRef =
      canReference && (referenceKinds ? !!referenceKinds[kindOf(o)] : !isVid);
    const tags = o.tags ?? [];
    const inEditor = isVid && Boolean(editorSourceKeys?.has(k));
    const durLabel = isVid || isAud ? formatMediaDuration(o.duration_s) : "";
    const durTitle = isVid || isAud ? formatMediaDurationTitle(o.duration_s) : "";
    const resLabel = formatResolution(o.width, o.height);

    return (
      <div
        key={k}
        data-library-card={k}
        onContextMenu={(e) => openCardContextMenu(o, e)}
        onMouseEnter={() => {
          if (!hoverPreview || !isVid || mediaHidden || selecting) return;
          if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = window.setTimeout(() => {
            setHoveredVideoKey(k);
          }, 180);
        }}
        onMouseLeave={() => {
          if (hoverTimerRef.current !== null) {
            window.clearTimeout(hoverTimerRef.current);
            hoverTimerRef.current = null;
          }
          if (hoveredVideoKey === k) setHoveredVideoKey(null);
        }}
        className={clsx(
          "group relative overflow-hidden rounded-xl border bg-bg transition-all duration-150",
          naturalMasonry ? "break-inside-avoid mb-3" : "aspect-video",
          layout === "masonry" && !naturalMasonry && "break-inside-avoid mb-3",
          isMulti || isActive
            ? "border-accent ring-1 ring-accent shadow-[0_0_16px_rgb(124_92_255/0.25)]"
            : "border-border hover:border-border-strong hover:shadow-[var(--shadow-panel)]"
        )}
      >
        <button
          type="button"
          onClick={(e) => handleCardClick(o, e)}
          onDoubleClick={() => {
            if (!selecting && !mediaHidden) {
              onPreviewOutput(o, items, isActive ? (lookup?.job ?? null) : null);
            }
          }}
          className={clsx(
            "block w-full select-none [&_img]:pointer-events-none [&_img]:select-none",
            naturalMasonry ? "" : "h-full",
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
              showPlayOverlay={!selecting && hoveredVideoKey !== k}
              imgClassName={
                naturalMasonry
                  ? "block h-auto w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  : "h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
              }
            />
          )}
        </button>

        {/* Video hover preview */}
        {hoverPreview && isVid && hoveredVideoKey === k && !mediaHidden && !selecting && (
          <video
            src={o.url}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
        )}

        {/* Top-left selection badge or subtle tag pills */}
        {selecting ? (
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
        ) : (
          tags.length > 0 &&
          !mediaHidden && (
            <div className="pointer-events-none absolute left-2 top-2 flex max-w-[75%] flex-wrap gap-1">
              {tags.slice(0, 2).map((tg) => (
                <span
                  key={tg}
                  className="truncate rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-medium text-accent-hover backdrop-blur-sm"
                >
                  #{tg}
                </span>
              ))}
              {tags.length > 2 && (
                <span className="rounded bg-black/65 px-1 py-0.5 text-[9px] text-white/80 backdrop-blur-sm">
                  +{tags.length - 2}
                </span>
              )}
            </div>
          )
        )}

        {/* Top-right favorite star */}
        <button
          type="button"
          data-no-marquee="true"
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

        {/* Resting bottom-left In-Editor badge */}
        {!selecting && !mediaHidden && inEditor && (
          <span
            data-no-marquee="true"
            title={t.cardAlreadyInEditor}
            className="pointer-events-none absolute bottom-2 left-2 z-10 inline-flex items-center gap-1 rounded-md border border-accent/60 bg-black/75 px-1.5 py-0.5 text-[9px] font-semibold text-accent-hover backdrop-blur-sm transition-opacity duration-150 group-hover:opacity-0"
          >
            <Scissors size={9} />
            <span>{t.cardInEditor}</span>
          </span>
        )}

        {/* Resting bottom-right duration / audio / project badge */}
        {!selecting && !mediaHidden && (durLabel || (isVid && o.has_editor_project)) && (
          <span
            data-no-marquee="true"
            title={durTitle || (o.has_editor_project ? t.cardEditableProject : undefined)}
            className="pointer-events-none absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white/90 backdrop-blur-sm transition-opacity duration-150 group-hover:opacity-0"
          >
            {isVid && o.has_editor_project && (
              <Scissors size={9} className="text-accent-hover" />
            )}
            {isVid && o.has_audio && <Volume2 size={9} className="text-white/80" />}
            {durLabel && <span>{durLabel}</span>}
          </span>
        )}

        {/* Bottom hover action bar */}
        {!selecting && (
          <div
            data-no-marquee="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 pb-1.5 pt-6 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              {durLabel && (
                <span className="shrink-0 font-mono text-[9px] font-semibold text-white/95" title={durTitle}>
                  {durLabel}
                </span>
              )}
              <span className="shrink-0 font-mono text-[9px] text-white/80" title={resLabel || undefined}>
                {fmtSize(o.size)}
              </span>
              {resLabel && (
                <span className="hidden shrink-0 font-mono text-[9px] text-white/70 xl:inline">
                  {resLabel}
                </span>
              )}
              {o.workflow_name && (
                <span className="truncate rounded bg-black/55 px-1.5 py-0.5 text-[9px] text-white/85">
                  {o.workflow_name}
                </span>
              )}
            </div>
            <span className="flex shrink-0 gap-1">
              {isVid && (onAddVideosToEditor || onEditVideos) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onAddVideosToEditor) onAddVideosToEditor([o]);
                    else onEditVideos?.([o]);
                  }}
                  className={clsx(
                    "pointer-events-auto rounded-md p-1 backdrop-blur-sm transition-colors",
                    inEditor
                      ? "bg-accent/80 text-white hover:bg-accent"
                      : "bg-black/65 text-white/85 hover:text-accent-hover"
                  )}
                  title={inEditor ? t.cardAlreadyInEditor : t.cardAddToEditor}
                >
                  {inEditor ? <Check size={12} /> : <Scissors size={12} />}
                </button>
              )}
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
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {/* Header */}
      <header className="flex flex-wrap items-center gap-2.5 border-b border-border bg-panel/70 px-5 py-3 backdrop-blur-md">
        <div className="relative min-w-[200px] flex-1 max-w-md">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t.librarySearchPlaceholder}
            title={t.librarySearchDateHint}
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
          <option value="duration_desc">{t.librarySortLongest}</option>
          <option value="duration_asc">{t.librarySortShortest}</option>
          <option value="name_asc">{t.librarySortName}</option>
          <option value="favorited_desc">{t.librarySortFavorites}</option>
        </select>

        {/* Layout + Density + Date Group + Hover Preview */}
        <div className="flex items-center gap-1 rounded-lg border border-border bg-bg-elev/70 p-1">
          <button
            type="button"
            onClick={() => setLayout("grid")}
            title={t.libraryLayoutGrid}
            aria-pressed={layout === "grid"}
            className={clsx(
              "rounded-md p-1.5 transition-colors",
              layout === "grid" ? "bg-accent/18 text-accent-hover" : "text-muted hover:text-text"
            )}
          >
            <LayoutGrid size={14} />
          </button>
          <button
            type="button"
            onClick={() => setLayout("masonry")}
            title={t.libraryLayoutMasonry}
            aria-pressed={layout === "masonry"}
            className={clsx(
              "rounded-md p-1.5 transition-colors",
              layout === "masonry" ? "bg-accent/18 text-accent-hover" : "text-muted hover:text-text"
            )}
          >
            <Columns3 size={14} />
          </button>

          <span className="mx-0.5 h-4 w-px bg-border" />

          {([
            ["sm", "S", t.libraryDensitySmall],
            ["md", "M", t.libraryDensityMedium],
            ["lg", "L", t.libraryDensityLarge],
          ] as const).map(([val, label, title]) => (
            <button
              key={val}
              type="button"
              onClick={() => setDensity(val)}
              title={title}
              aria-pressed={density === val}
              className={clsx(
                "rounded-md px-1.5 py-1 font-mono text-[10px] font-semibold transition-colors",
                density === val ? "bg-accent/18 text-accent-hover" : "text-muted hover:text-text"
              )}
            >
              {label}
            </button>
          ))}

          <span className="mx-0.5 h-4 w-px bg-border" />

          <button
            type="button"
            onClick={toggleGroupByDate}
            title={t.libraryGroupByDate}
            aria-pressed={groupByDate}
            className={clsx(
              "rounded-md p-1.5 transition-colors",
              groupByDate ? "bg-accent/18 text-accent-hover" : "text-muted hover:text-text"
            )}
          >
            <CalendarDays size={14} />
          </button>
          <button
            type="button"
            onClick={toggleHoverPreview}
            title={t.libraryHoverPreview}
            aria-pressed={hoverPreview}
            className={clsx(
              "rounded-md p-1.5 transition-colors",
              hoverPreview ? "bg-accent/18 text-accent-hover" : "text-muted hover:text-text"
            )}
          >
            <PlayCircle size={14} />
          </button>
        </div>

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

      {activeJobsBar}

      {/* Active Filter Chips */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/70 bg-bg-elev/60 px-5 py-2 text-[11px]">
          {parsedSearch.textQuery.trim() && (
            <button
              type="button"
              onClick={() => {
                const rest = parsedSearch.matchedTokens.join(" ");
                setSearchInput(rest);
                onUpdateFilters({ q: rest });
              }}
              className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-accent-hover hover:bg-accent/20"
            >
              <span>“{parsedSearch.textQuery.trim()}”</span>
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
          {filters.excludeFavorites && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ excludeFavorites: false })}
              className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-amber-300 hover:bg-amber-400/20"
            >
              <Filter size={10} />
              <span>{t.libraryExcludeFavoritesChip}</span>
              <X size={11} />
            </button>
          )}
          {filters.collectionId && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ collectionId: "" })}
              className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-accent-hover hover:bg-accent/20"
            >
              <FolderHeart size={10} />
              <span>{selectedCollectionLabel}</span>
              <X size={11} />
            </button>
          )}
          {filters.tag && (
            <button
              type="button"
              onClick={() => onUpdateFilters({ tag: "" })}
              className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-accent-hover hover:bg-accent/20"
            >
              <Tag size={10} />
              <span>#{filters.tag}</span>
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
          {effectiveDate.source !== "none" && (
            <button
              type="button"
              onClick={clearDateFilter}
              className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-accent-hover hover:bg-accent/20"
            >
              <Calendar size={10} />
              <span>
                {effectiveDate.source === "preset"
                  ? filters.datePreset === "today"
                    ? t.libraryDateToday
                    : filters.datePreset === "7d"
                    ? t.libraryDate7d
                    : t.libraryDate30d
                  : formatDateRangeLabel(effectiveDate.fromYmd, effectiveDate.toYmd)}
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
      {groupByDate && (
        <DateTimelineBar
          timeline={timeline}
          loading={timelineLoading}
          activeFromYmd={effectiveDate.fromYmd}
          activeToYmd={effectiveDate.toYmd}
          hasActiveDateFilter={effectiveDate.source !== "none"}
          onSelectRange={applyDateRange}
          onClearDate={clearDateFilter}
        />
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div
            ref={scrollRef}
            onPointerDown={handleGridPointerDown}
            className="flex-1 overflow-y-auto select-none"
          >
            <div ref={gridWrapRef} className="relative min-h-full p-5">
            {marqueeBox && (
              <div
                style={{
                  left: marqueeBox.left,
                  top: marqueeBox.top,
                  width: marqueeBox.width,
                  height: marqueeBox.height,
                }}
                className="pointer-events-none absolute z-20 rounded-md border border-accent bg-accent/15 shadow-[0_0_12px_rgb(124_92_255/0.25)]"
              />
            )}
            {mediaHidden && items.length > 0 && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-border bg-panel/60 px-3 py-2 text-[11px] text-muted">
                <span className="flex items-center gap-1.5">
                  <EyeOff size={13} className="text-accent" />
                  {t.outputsHiddenNotice}
                </span>
                {onToggleMediaHidden && (
                  <button
                    type="button"
                    data-no-marquee="true"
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
                    data-no-marquee="true"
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

            <div className={clsx("space-y-6", loading && "opacity-60 transition-opacity")}>
              {sections.map((sec) => {
                const isCollapsed = groupByDate && collapsedDateGroups.has(sec.key);
                const allGroupSelected =
                  selecting &&
                  sec.items.length > 0 &&
                  sec.items.every((it) => selectedMulti.has(keyOf(it)));
                const isAlreadyIsolated =
                  Boolean(sec.rangeFromYmd && sec.rangeToYmd) &&
                  effectiveDate.fromYmd === sec.rangeFromYmd &&
                  effectiveDate.toYmd === sec.rangeToYmd;

                return (
                  <section key={sec.key}>
                    {groupByDate && sec.label && (
                      <div
                        data-no-marquee="true"
                        className="sticky top-0 z-10 -mx-1 mb-2.5 flex items-center justify-between gap-2 border-b border-border/50 bg-bg/90 px-1 py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted backdrop-blur-sm"
                      >
                        <button
                          type="button"
                          onClick={() => toggleDateGroupCollapsed(sec.key)}
                          className="flex min-w-0 items-center gap-1.5 text-left transition-colors hover:text-text"
                        >
                          {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                          <span className="truncate">{sec.label}</span>
                          <span className="rounded bg-panel px-1.5 py-0.5 font-mono text-[10px] text-faint">
                            {sec.items.length}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleSelectDateGroup(sec.items)}
                            title={allGroupSelected ? t.libraryGroupDeselect : t.libraryGroupSelect}
                            className={clsx(
                              "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal transition-colors",
                              allGroupSelected
                                ? "border-accent/60 bg-accent/15 text-accent-hover"
                                : "border-border bg-panel/70 text-muted hover:border-border-strong hover:text-text"
                            )}
                          >
                            <CheckSquare size={10} />
                            <span>{allGroupSelected ? t.libraryGroupDeselect : t.libraryGroupSelect}</span>
                          </button>
                          {sec.rangeFromYmd && sec.rangeToYmd && !isAlreadyIsolated && (
                            <button
                              type="button"
                              onClick={() => applyDateRange(sec.rangeFromYmd, sec.rangeToYmd)}
                              title={t.libraryGroupIsolate}
                              className="inline-flex items-center gap-1 rounded border border-border bg-panel/70 px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal text-muted transition-colors hover:border-accent/50 hover:text-accent-hover"
                            >
                              <Filter size={10} />
                              <span>{t.libraryGroupIsolate}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {!isCollapsed && <div className={gridClass}>{sec.items.map(renderCard)}</div>}
                  </section>
                );
              })}
            </div>

            {paginationMode === "continuous" && hasMore && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  data-no-marquee="true"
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
          </div>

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
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedMultiItems.length === 2 && (
                  <button
                    type="button"
                    disabled={batchBusy !== null}
                    onClick={() => setComparePair([selectedMultiItems[0], selectedMultiItems[1]])}
                    className="flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 disabled:opacity-40"
                  >
                    <Columns2 size={11} />
                    {t.libraryCompare}
                  </button>
                )}

                {onEditVideos && selectedVideoItems.length >= 1 && (
                  <button
                    type="button"
                    disabled={batchBusy !== null}
                    onClick={() => {
                      onEditVideos(selectedVideoItems);
                      exitSelect();
                    }}
                    title={t.libraryEditVideosTooltip}
                    className="flex items-center gap-1.5 rounded-lg border border-accent/60 bg-accent/20 px-3 py-1 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/30 disabled:opacity-40"
                  >
                    <Scissors size={11} />
                    {format(t.libraryEditVideos, selectedVideoItems.length)}
                  </button>
                )}

                <button
                  type="button"
                  disabled={selectedMulti.size === 0 || batchBusy !== null}
                  onClick={() => {
                    if (window.innerWidth >= 1024) {
                      setInspectorOpen(true);
                    } else {
                      setBatchModalOpen(true);
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-accent/50 bg-accent/15 px-3 py-1 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/25 disabled:opacity-40"
                >
                  <Layers size={11} />
                  {t.libraryBatchEdit} ({selectedMulti.size})
                </button>

                {onOpenExport && (
                  <button
                    type="button"
                    disabled={selectedMulti.size === 0 || batchBusy !== null}
                    onClick={() => onOpenExport(selectedMultiItems)}
                    className="flex items-center gap-1 rounded-lg border border-border bg-bg-elev px-2.5 py-1 text-[11px] font-medium text-text transition-colors hover:border-accent/50 hover:text-accent-hover disabled:opacity-40"
                  >
                    <FolderUp size={11} />
                    {t.libraryExport}
                  </button>
                )}

                {filters.collectionId && (
                  <button
                    type="button"
                    onClick={() => void batchRemoveFromActiveCollection()}
                    disabled={selectedMulti.size === 0 || batchBusy !== null}
                    className="flex items-center gap-1 rounded-lg border border-border bg-bg-elev px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-danger/50 hover:text-danger disabled:opacity-40"
                  >
                    <FolderMinus size={11} />
                    {t.libraryRemoveFromCollection}
                  </button>
                )}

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

        {/* Right: Docked Batch Curation OR Single-Item Metadata Inspector */}
        {inspectorOpen && (
          <div className="hidden w-[390px] shrink-0 flex-col border-l border-border bg-bg/90 lg:flex xl:w-[420px]">
            {showBatchInInspector ? (
              <BatchAnnotationsPanel
                items={selectedMultiItems}
                allTags={allTagsList}
                collections={collectionsList}
                mediaHidden={mediaHidden}
                onBatchAnnotations={handleBatchAnnotationsUpdate}
                onCreateAndAddBatchCollection={handleBatchCreateAndAddCollection}
                onBatchFavorite={(targets, fav) => batchFavoriteSelected(fav, targets)}
                onClose={toggleInspectorOpen}
              />
            ) : selectedItem ? (
              <>
                <div className="border-b border-border bg-panel/70 px-3 py-2">
                  {renamingKey === keyOf(selectedItem) ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!onRenameOutput || renameBusy) return;
                        const trimmed = renameValue.trim();
                        if (!trimmed) return;
                        const oldK = keyOf(selectedItem);
                        setRenameBusy(true);
                        setRenameError("");
                        onRenameOutput(selectedItem, trimmed)
                          .then((updated) => {
                            if (!updated) return;
                            const newK = keyOf(updated);
                            jobCacheRef.current.delete(oldK);
                            setItems((prev) => prev.map((it) => (keyOf(it) === oldK ? updated : it)));
                            setSelectedKey(newK);
                            setRenamingKey(null);
                          })
                          .catch((err) => {
                            setRenameError(err instanceof Error ? err.message : t.libraryRenameError);
                          })
                          .finally(() => setRenameBusy(false));
                      }}
                      className="flex items-center gap-1"
                    >
                      {(() => {
                        const dot = selectedItem.filename.lastIndexOf(".");
                        const ext = dot > 0 ? selectedItem.filename.slice(dot) : "";
                        return (
                          <>
                            <input
                              type="text"
                              autoFocus
                              value={renameValue}
                              disabled={renameBusy}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                  setRenamingKey(null);
                                  setRenameError("");
                                }
                              }}
                              placeholder={t.libraryRenamePlaceholder}
                              className="min-w-0 flex-1 rounded-md border border-accent/50 bg-bg-elev px-2 py-1 font-mono text-[11px] text-text outline-none"
                            />
                            {ext && (
                              <span className="shrink-0 font-mono text-[10px] text-faint">{ext}</span>
                            )}
                          </>
                        );
                      })()}
                      <button
                        type="submit"
                        disabled={!renameValue.trim() || renameBusy}
                        className="rounded-md border border-accent/50 bg-accent/15 p-1 text-accent-hover hover:bg-accent/25 disabled:opacity-40"
                      >
                        <Check size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={renameBusy}
                        onClick={() => {
                          setRenamingKey(null);
                          setRenameError("");
                        }}
                        className="rounded-md border border-border p-1 text-muted hover:text-text"
                      >
                        <X size={12} />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span
                        className="min-w-0 flex-1 truncate font-mono text-[11px] text-text"
                        title={selectedItem.filename}
                      >
                        {selectedItem.filename}
                      </span>
                      {onRenameOutput && (
                        <button
                          type="button"
                          onClick={() => {
                            const dot = selectedItem.filename.lastIndexOf(".");
                            const stem = dot > 0 ? selectedItem.filename.slice(0, dot) : selectedItem.filename;
                            setRenamingKey(keyOf(selectedItem));
                            setRenameValue(stem);
                            setRenameError("");
                          }}
                          title={t.libraryRename}
                          className="rounded-md border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-text"
                        >
                          <Pencil size={12} />
                        </button>
                      )}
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
                      {onEditVideos && isVideoFile(selectedItem.filename) && (
                        <button
                          type="button"
                          onClick={() => onEditVideos([selectedItem])}
                          title={t.libraryEditVideo}
                          className="rounded-md border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-accent-hover"
                        >
                          <Scissors size={13} />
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
                      {onRevealInFolder && (
                        <button
                          type="button"
                          onClick={() => onRevealInFolder(selectedItem)}
                          title={t.libraryShowInFolder}
                          className="rounded-md border border-border bg-bg-elev p-1.5 text-muted transition-colors hover:border-accent/50 hover:text-text"
                        >
                          <FolderOpen size={13} />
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
                  )}
                  {renameError && (
                    <div className="mt-1 text-[10px] text-danger">{renameError}</div>
                  )}
                </div>

                <div className="max-h-[42%] shrink-0 overflow-y-auto">
                  <MediaAnnotationsCard
                    item={selectedItem}
                    allTags={allTagsList}
                    collections={collectionsList}
                    onSaveAnnotations={handleCardSaveAnnotations}
                    onToggleCollection={handleCardToggleCollection}
                    onCreateAndAddCollection={onCreateAndAddCollection}
                  />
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
                    onRestoreEditorProject={onRestoreEditorProject}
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

      {/* Narrow-screen fallback modal for Batch Edit */}
      {batchModalOpen && selectedMultiItems.length > 0 &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm lg:hidden"
            onClick={() => setBatchModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-[88vh] w-full max-w-md overflow-hidden rounded-2xl border border-border-strong bg-bg shadow-[var(--shadow-pop)]"
            >
              <BatchAnnotationsPanel
                items={selectedMultiItems}
                allTags={allTagsList}
                collections={collectionsList}
                mediaHidden={mediaHidden}
                onBatchAnnotations={handleBatchAnnotationsUpdate}
                onCreateAndAddBatchCollection={handleBatchCreateAndAddCollection}
                onBatchFavorite={(targets, fav) => batchFavoriteSelected(fav, targets)}
                onClose={() => setBatchModalOpen(false)}
              />
            </div>
          </div>,
          document.body
        )}

      {/* A/B Comparison Modal */}
      {comparePair && (
        <OutputCompareModal
          client={client}
          pair={comparePair}
          onClose={() => setComparePair(null)}
          onToggleFavorite={async (target) => {
            const updated = await onToggleFavorite(target);
            const nextFav = updated ? updated.is_favorite : !target.is_favorite;
            const tk = keyOf(target);
            setItems((prev) =>
              prev.map((it) => (keyOf(it) === tk ? { ...it, is_favorite: nextFav } : it))
            );
            setComparePair((prev) =>
              prev
                ? [
                    keyOf(prev[0]) === tk ? { ...prev[0], is_favorite: nextFav } : prev[0],
                    keyOf(prev[1]) === tk ? { ...prev[1], is_favorite: nextFav } : prev[1],
                  ]
                : null
            );
          }}
          onDelete={async (target) => {
            const tk = keyOf(target);
            await onDelete(target);
            jobCacheRef.current.delete(tk);
            setItems((prev) => prev.filter((it) => keyOf(it) !== tk));
            setTotal((n) => Math.max(0, n - 1));
            setSelectedMulti((prev) => {
              const next = new Set(prev);
              next.delete(tk);
              return next;
            });
            onChanged?.();
          }}
        />
      )}

      {/* Right-click Context Menu */}
      {contextMenu && (
        <MediaContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          client={client}
          target={contextMenu.item}
          batchItems={contextMenu.isBatch ? selectedMultiItems : undefined}
          lookup={contextLookup}
          loadingLookup={contextLoadingLookup}
          isInEditor={Boolean(editorSourceKeys?.has(keyOf(contextMenu.item)))}
          collections={collectionsList}
          targetCollectionIds={contextMenu.item.collection_ids ?? []}
          compareTarget={selectedItem}
          canReference={
            canReference &&
            (referenceKinds
              ? !!referenceKinds[kindOf(contextMenu.item)]
              : !isVideoFile(contextMenu.item.filename))
          }
          canUsePrompt={canUsePrompt}
          mediaHidden={mediaHidden}
          onPreview={(o, lookupJob) =>
            onPreviewOutput(o, items, lookupJob ?? (isActiveItem(o) ? lookup?.job ?? null : null))
          }
          onAddToEditor={onAddVideosToEditor}
          onOpenInEditor={onEditVideos}
          onUseAudioInEditor={onUseAudioInEditor}
          onRestoreEditorProject={onRestoreEditorProject}
          onImportJob={onImportJob}
          onUsePromptOnly={onUsePromptOnly}
          onOpenInHistory={onOpenInHistory}
          onDeleteJob={
            onDeleteJob
              ? async (jobId) => {
                  await onDeleteJob(jobId);
                  jobCacheRef.current.delete(keyOf(contextMenu.item));
                }
              : undefined
          }
          onUseAsInput={(o) => useAsInput(o)}
          onCompareWithSelected={(a, b) => setComparePair([a as LibraryItem, b as LibraryItem])}
          onToggleFavorite={async (o) => {
            await handleToggleFavorite(o);
          }}
          onToggleCollection={(o, cid, add) =>
            handleCardToggleCollection(o as LibraryItem, cid, add)
          }
          onFilterWorkflow={(wfId) => onUpdateFilters({ workflowId: wfId })}
          onFilterDate={(mtime) => {
            const ymd = toLocalYmd(new Date(mtime * 1000));
            applyDateRange(ymd, ymd);
          }}
          onStartRename={
            onRenameOutput
              ? (o) => {
                  const targetItem = o as LibraryItem;
                  const tk = keyOf(targetItem);
                  const dot = targetItem.filename.lastIndexOf(".");
                  const stem = dot > 0 ? targetItem.filename.slice(0, dot) : targetItem.filename;
                  if (window.innerWidth >= 1024) {
                    setSelectedKey(tk);
                    setInspectorOpen(true);
                    setRenamingKey(tk);
                    setRenameValue(stem);
                    setRenameError("");
                  } else {
                    const nextStem = window.prompt(t.libraryRename, stem);
                    if (nextStem && nextStem.trim()) {
                      void onRenameOutput(targetItem, nextStem.trim()).then((updated) => {
                        if (!updated) return;
                        jobCacheRef.current.delete(tk);
                        setItems((prev) =>
                          prev.map((it) => (keyOf(it) === tk ? updated : it))
                        );
                        setSelectedKey(keyOf(updated));
                      });
                    }
                  }
                }
              : undefined
          }
          onExport={onOpenExport}
          onRevealInFolder={onRevealInFolder}
          onDelete={(o) => removeOne(o)}
          onBatchCompare={(pair) => setComparePair([pair[0] as LibraryItem, pair[1] as LibraryItem])}
          onBatchEdit={() => {
            if (window.innerWidth >= 1024) setInspectorOpen(true);
            else setBatchModalOpen(true);
          }}
          onBatchFavorite={(targets, fav) => batchFavoriteSelected(fav, targets)}
          onBatchDownload={async () => {
            await downloadSelected();
          }}
          onBatchDelete={async () => {
            await removeSelected();
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );

  function isActiveItem(o: OutputFile) {
    return !selecting && selectedKey === keyOf(o);
  }
}
