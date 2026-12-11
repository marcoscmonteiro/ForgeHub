import { AlertTriangle, Braces, Check, ChevronDown, ChevronUp, Copy, Download, Eye, EyeOff, History, Images, Maximize2, MessageSquare, Music, Play, RotateCcw, Scissors, Settings, Wrench, X } from "lucide-react";
import { Dispatch, SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BatchNotesMode,
  BatchRecord,
  EditorProjectLoadResponse,
  EditorProjectSummary,
  EnhancerEngine,
  ForgeHubClient,
  ForgeHubSettings,
  ForgehubBridge,
  JobRecord,
  LibraryFacetsResponse,
  LibraryItem,
  OutputFile,
  UpdateInfo,
  Workflow,
} from "./api";
import { firstWithRole, hasRole, primaryPromptKey } from "./paramRoles";
import ActiveJobsBar from "./components/ActiveJobsBar";
import ChatDrawer from "./components/ChatDrawer";
import ExportMediaModal from "./components/ExportMediaModal";
import JobsHistoryDrawer from "./components/JobsHistoryDrawer";
import LibrarySidebar, { DEFAULT_LIBRARY_FILTERS, LibraryFilters } from "./components/LibrarySidebar";
import type { AppMode } from "./components/ModeSwitcher";
import OnboardingWizard from "./components/OnboardingWizard";
import OutputsGallery, { GALLERY_PAGE_SIZES, GalleryPaginationMode } from "./components/OutputsGallery";
import OutputLightbox from "./components/OutputLightbox";
import OutputsLibraryView from "./components/OutputsLibraryView";
import OutputThumb, { isAudioFile, isVideoFile } from "./components/OutputThumb";
import RecipeForm from "./components/RecipeForm";
import SettingsDialog, { SettingsSection } from "./components/SettingsDialog";
import Sidebar from "./components/Sidebar";
import WildcardManagerModal from "./components/wildcards/WildcardManagerModal";
import RestoreProjectConfirmModal from "./components/editor/RestoreProjectConfirmModal";
import VideoEditorView from "./components/editor/VideoEditorView";
import WorkflowStudioView from "./components/studio/WorkflowStudioView";
import {
  buildEditorProjectPayload,
  clamp,
  clipKey,
  createDefaultExportSettings,
  createDefaultSegmentEffects,
  type EditorAudioTrack,
  type EditorExportSettings,
  isImageFilename,
  makeSegmentId,
  type TimelineSegment,
  type TrimDraft,
} from "./components/editor/types";
import { LangContext, Language, format, getStoredLang, storeLang, useT } from "./i18n";

interface PendingImport {
  workflowId: string;
  values: Record<string, unknown>;
  imageSlots: Record<string, string[]>;
  texts: Record<string, string>;
  notice: string;
}

interface WorkflowDraft {
  values: Record<string, unknown>;
  imageSlots: Record<string, string[]>;
  jobTexts: Record<string, string>;
}

const DRAFTS_STORAGE_KEY = "forgehub.workflowDrafts";
const MAX_INLINE_DATA_LEN = 4096;

function buildWorkflowDefaults(wf: Workflow | null): Record<string, unknown> {
  const defaults: Record<string, unknown> = {};
  for (const p of wf?.parameters || []) {
    if (p.default !== undefined && p.default !== null) defaults[p.key] = p.default;
  }
  return defaults;
}

function loadStoredDrafts(): Record<string, WorkflowDraft> {
  try {
    const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, WorkflowDraft> = {};
    for (const [wfId, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Partial<WorkflowDraft>;
      out[wfId] = {
        values: e.values && typeof e.values === "object" ? { ...e.values } : {},
        imageSlots: e.imageSlots && typeof e.imageSlots === "object" ? { ...e.imageSlots } : {},
        jobTexts: e.jobTexts && typeof e.jobTexts === "object" ? { ...e.jobTexts } : {},
      };
    }
    return out;
  } catch {
    return {};
  }
}

function sanitizeDraftForStorage(draft: WorkflowDraft): WorkflowDraft {
  const cleanValues: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(draft.values || {})) {
    if (typeof v === "string" && v.startsWith("data:") && v.length > MAX_INLINE_DATA_LEN) {
      continue;
    }
    cleanValues[k] = v;
  }
  const cleanSlots: Record<string, string[]> = {};
  for (const [k, list] of Object.entries(draft.imageSlots || {})) {
    if (!Array.isArray(list)) continue;
    const kept = list.filter(
      (item) => typeof item === "string" && !(item.startsWith("data:") && item.length > MAX_INLINE_DATA_LEN)
    );
    if (kept.length > 0) cleanSlots[k] = kept;
  }
  return {
    values: cleanValues,
    imageSlots: cleanSlots,
    jobTexts: draft.jobTexts || {},
  };
}

function saveStoredDrafts(drafts: Record<string, WorkflowDraft>): void {
  try {
    const payload: Record<string, WorkflowDraft> = {};
    for (const [wfId, d] of Object.entries(drafts)) {
      payload[wfId] = sanitizeDraftForStorage(d);
    }
    localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* ignore storage quota / privacy mode errors */
  }
}

function restoreWorkflowDraft(wf: Workflow, draft: WorkflowDraft | undefined): WorkflowDraft {
  const defaults = buildWorkflowDefaults(wf);
  if (!draft) {
    return { values: defaults, imageSlots: {}, jobTexts: {} };
  }
  const merged: Record<string, unknown> = { ...defaults, ...(draft.values || {}) };
  for (const p of wf.parameters || []) {
    if (
      p.type === "select" &&
      Array.isArray(p.options) &&
      p.options.length > 0 &&
      typeof merged[p.key] === "string" &&
      !p.options.includes(merged[p.key] as string)
    ) {
      if (defaults[p.key] !== undefined) {
        merged[p.key] = defaults[p.key];
      } else {
        delete merged[p.key];
      }
    }
  }
  const validImageKeys = new Set(
    (wf.parameters || []).filter((p) => p.type === "images").map((p) => p.key)
  );
  const restoredSlots: Record<string, string[]> = {};
  for (const [k, list] of Object.entries(draft.imageSlots || {})) {
    if (validImageKeys.has(k) && Array.isArray(list) && list.length > 0) {
      restoredSlots[k] = [...list];
    }
  }
  return {
    values: merged,
    imageSlots: restoredSlots,
    jobTexts: { ...(draft.jobTexts || {}) },
  };
}

export default function App() {
  const [lang, setLangState] = useState<Language>(getStoredLang);
  const t = useT();

  const [backendUrl] = useState(
    () =>
      // Inside Electron the bundled backend is authoritative — a stale
      // localStorage override (e.g. an old remote URL) must not win.
      (window as { forgehub?: { backendUrl?: string } }).forgehub?.backendUrl ??
      localStorage.getItem("forgehub.backend") ??
      ""
  );
  const client = useMemo(() => new ForgeHubClient(backendUrl), [backendUrl]);
  const setLang = useCallback(
    (l: Language) => {
      setLangState(l);
      storeLang(l);
      client.saveSettings({ lang: l }).catch(() => {});
    },
    [client],
  );

  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const selectedIdRef = useRef("");
  selectedIdRef.current = selectedId;

  const selectWorkflow = useCallback((id: string) => {
    const cleaned = id.trim();
    if (!cleaned) {
      setSelectedId("");
      return;
    }
    const changed = cleaned !== selectedIdRef.current;
    setSelectedId(cleaned);
    if (!changed) return;
    try {
      localStorage.setItem("forgehub.lastWorkflowId", cleaned);
    } catch {
      /* ignore */
    }
    client.saveSettings({ last_workflow_id: cleaned }).catch(() => {});
  }, [client]);

  const [endpointId, setEndpointId] = useState("");
  const [error, setError] = useState("");

  const [values, setValues] = useState<Record<string, unknown>>({});
  const [imageSlots, setImageSlots] = useState<Record<string, string[]>>({});
  const pendingImportRef = useRef<PendingImport | null>(null);
  const draftsRef = useRef<Record<string, WorkflowDraft>>(loadStoredDrafts());
  const appliedWfIdRef = useRef<string>("");

  const [activeJobs, setActiveJobs] = useState<JobRecord[]>([]);
  const [activeBatches, setActiveBatches] = useState<BatchRecord[]>([]);
  const [cancellingIds, setCancellingIds] = useState<Set<string>>(new Set());
  const [cancellingBatchIds, setCancellingBatchIds] = useState<Set<string>>(new Set());
  const [repeatInput, setRepeatInput] = useState("1");
  const repeatInputRef = useRef<HTMLInputElement | null>(null);
  const parseRepeatCount = (raw: string): number => {
    const n = parseInt(raw, 10);
    if (Number.isNaN(n) || n < 1) return 1;
    return Math.min(500, n);
  };
  const stepRepeatCount = (delta: number) => {
    const next = Math.max(1, Math.min(500, parseRepeatCount(repeatInput) + delta));
    setRepeatInput(String(next));
  };
  const [batchConfirmThreshold, setBatchConfirmThresholdState] = useState<number>(() => {
    try {
      const raw = localStorage.getItem("forgehub.batchConfirmThreshold");
      if (raw === null) return 20;
      const n = parseInt(raw, 10);
      return Number.isNaN(n) ? 20 : Math.max(0, Math.min(500, n));
    } catch {
      return 20;
    }
  });
  const setBatchConfirmThreshold = useCallback((threshold: number) => {
    const clamped = Math.max(0, Math.min(500, Math.floor(threshold || 0)));
    setBatchConfirmThresholdState(clamped);
    try {
      localStorage.setItem("forgehub.batchConfirmThreshold", String(clamped));
    } catch {
      /* ignore */
    }
    client.saveSettings({ batch_confirm_threshold: clamped }).catch(() => {});
  }, [client]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("forgehub.favoriteWorkflows") || "[]");
      return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  });
  const toggleFavorite = useCallback((id: string) => {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      const list = [...next];
      try {
        localStorage.setItem("forgehub.favoriteWorkflows", JSON.stringify(list));
      } catch {
        /* ignore */
      }
      client.saveSettings({ favorite_workflows: list }).catch(() => {});
      return next;
    });
  }, [client]);
  const [favoritesOnlyDefault, setFavoritesOnlyDefaultState] = useState<boolean>(() => {
    try {
      return localStorage.getItem("forgehub.favoritesOnlyDefault") === "1";
    } catch {
      return false;
    }
  });
  const [favoritesOnly, setFavoritesOnlyState] = useState<boolean>(favoritesOnlyDefault);
  const favoritesToggledByUserRef = useRef(false);
  const setFavoritesOnly = useCallback((value: boolean) => {
    favoritesToggledByUserRef.current = true;
    setFavoritesOnlyState(value);
  }, []);
  const setFavoritesOnlyDefault = useCallback((value: boolean) => {
    setFavoritesOnlyDefaultState(value);
    setFavoritesOnlyState(value);
    try {
      localStorage.setItem("forgehub.favoritesOnlyDefault", value ? "1" : "0");
    } catch {
      /* ignore */
    }
    client.saveSettings({ favorites_only_default: value }).catch(() => {});
  }, [client]);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("forgehub-collapsed-groups") || "[]");
      return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  });
  const toggleCollapsedGroup = useCallback((cat: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      const list = [...next];
      try {
        localStorage.setItem("forgehub-collapsed-groups", JSON.stringify(list));
      } catch {
        /* ignore */
      }
      client.saveSettings({ collapsed_groups: list }).catch(() => {});
      return next;
    });
  }, [client]);
  const applyUiPrefsFromSettings = useCallback(
    (s: ForgeHubSettings, opts?: { migrateLocalIfEmpty?: boolean; forceActive?: boolean }) => {
      const remoteFavs = Array.isArray(s.favorite_workflows)
        ? s.favorite_workflows.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        : [];
      const remoteDefault = Boolean(s.favorites_only_default);
      const remoteLang: Language =
        s.lang === "it" || s.lang === "es" || s.lang === "pt" || s.lang === "en" ? s.lang : "en";
      const remoteGalleryMode: GalleryPaginationMode =
        s.outputs_pagination_mode === "paged" ? "paged" : "continuous";
      const remotePageSize =
        typeof s.outputs_page_size === "number" &&
        (GALLERY_PAGE_SIZES as readonly number[]).includes(s.outputs_page_size)
          ? s.outputs_page_size
          : 100;
      const remoteBatchConfirm =
        typeof s.batch_confirm_threshold === "number" && Number.isFinite(s.batch_confirm_threshold)
          ? Math.max(0, Math.min(500, Math.floor(s.batch_confirm_threshold)))
          : 20;
      const remoteHidden = Boolean(s.outputs_hidden);
      const remoteCollapsed = Array.isArray(s.collapsed_groups)
        ? s.collapsed_groups.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        : [];
      const remoteLastWorkflow = typeof s.last_workflow_id === "string" ? s.last_workflow_id.trim() : "";

      const migratePatch: Partial<ForgeHubSettings> = {};
      if (opts?.migrateLocalIfEmpty) {
        try {
          if (remoteFavs.length === 0) {
            const localFavs = JSON.parse(localStorage.getItem("forgehub.favoriteWorkflows") || "[]");
            if (Array.isArray(localFavs) && localFavs.length > 0) {
              migratePatch.favorite_workflows = localFavs.filter(
                (x): x is string => typeof x === "string" && x.trim().length > 0
              );
            }
          }
          if (!remoteDefault && localStorage.getItem("forgehub.favoritesOnlyDefault") === "1") {
            migratePatch.favorites_only_default = true;
          }
          const localLang = getStoredLang();
          if (remoteLang === "en" && localLang !== "en") {
            migratePatch.lang = localLang;
          }
          if (remoteGalleryMode === "continuous" && localStorage.getItem("forgehub.outputsPaginationMode") === "paged") {
            migratePatch.outputs_pagination_mode = "paged";
          }
          const localPageSize = Number(localStorage.getItem("forgehub.outputsPageSize"));
          if (
            remotePageSize === 100 &&
            (GALLERY_PAGE_SIZES as readonly number[]).includes(localPageSize) &&
            localPageSize !== 100
          ) {
            migratePatch.outputs_page_size = localPageSize;
          }
          const rawBatch = localStorage.getItem("forgehub.batchConfirmThreshold");
          if (remoteBatchConfirm === 20 && rawBatch !== null) {
            const parsedBatch = parseInt(rawBatch, 10);
            if (!Number.isNaN(parsedBatch) && parsedBatch !== 20) {
              migratePatch.batch_confirm_threshold = Math.max(0, Math.min(500, parsedBatch));
            }
          }
          if (!remoteHidden && localStorage.getItem("forgehub.outputsHidden") === "1") {
            migratePatch.outputs_hidden = true;
          }
          if (remoteCollapsed.length === 0) {
            const localCollapsed = JSON.parse(localStorage.getItem("forgehub-collapsed-groups") || "[]");
            if (Array.isArray(localCollapsed) && localCollapsed.length > 0) {
              migratePatch.collapsed_groups = localCollapsed.filter(
                (x): x is string => typeof x === "string" && x.trim().length > 0
              );
            }
          }
          if (!remoteLastWorkflow) {
            const localLast = (localStorage.getItem("forgehub.lastWorkflowId") || "").trim();
            if (localLast) {
              migratePatch.last_workflow_id = localLast;
            }
          }
        } catch {
          /* ignore */
        }
        if (Object.keys(migratePatch).length > 0) {
          client.saveSettings(migratePatch).catch(() => {});
        }
      }

      const finalFavs = migratePatch.favorite_workflows ?? remoteFavs;
      const finalDefault = migratePatch.favorites_only_default ?? remoteDefault;
      const finalLang = (migratePatch.lang ?? remoteLang) as Language;
      const finalGalleryMode = (migratePatch.outputs_pagination_mode ?? remoteGalleryMode) as GalleryPaginationMode;
      const finalPageSize = migratePatch.outputs_page_size ?? remotePageSize;
      const finalBatchConfirm = migratePatch.batch_confirm_threshold ?? remoteBatchConfirm;
      const finalHidden = migratePatch.outputs_hidden ?? remoteHidden;
      const finalCollapsed = migratePatch.collapsed_groups ?? remoteCollapsed;
      const finalLastWorkflow = migratePatch.last_workflow_id ?? remoteLastWorkflow;

      setFavoriteIds(new Set(finalFavs));
      setFavoritesOnlyDefaultState(finalDefault);
      if (opts?.forceActive || !favoritesToggledByUserRef.current) {
        setFavoritesOnlyState(finalDefault);
      }
      setLangState(finalLang);
      storeLang(finalLang);
      setGalleryModeState(finalGalleryMode);
      setGalleryPageSizeState(finalPageSize);
      setBatchConfirmThresholdState(finalBatchConfirm);
      setOutputsHidden(finalHidden);
      setCollapsedGroups(new Set(finalCollapsed));

      try {
        localStorage.setItem("forgehub.favoriteWorkflows", JSON.stringify(finalFavs));
        localStorage.setItem("forgehub.favoritesOnlyDefault", finalDefault ? "1" : "0");
        localStorage.setItem("forgehub.outputsPaginationMode", finalGalleryMode);
        localStorage.setItem("forgehub.outputsPageSize", String(finalPageSize));
        localStorage.setItem("forgehub.batchConfirmThreshold", String(finalBatchConfirm));
        localStorage.setItem("forgehub.outputsHidden", finalHidden ? "1" : "0");
        localStorage.setItem("forgehub-collapsed-groups", JSON.stringify(finalCollapsed));
        if (finalLastWorkflow) {
          localStorage.setItem("forgehub.lastWorkflowId", finalLastWorkflow);
        } else {
          localStorage.removeItem("forgehub.lastWorkflowId");
        }
      } catch {
        /* ignore */
      }
    },
    [client],
  );
  const prevActiveIdsRef = useRef<Set<string>>(new Set());
  const pollTimerRef = useRef<number | null>(null);
  const pollInFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const [now, setNow] = useState(Date.now());

  const [outputs, setOutputs] = useState<OutputFile[]>([]);
  const [outputsTotal, setOutputsTotal] = useState(0);
  const [outputsRefreshToken, setOutputsRefreshToken] = useState(0);
  const [galleryMode, setGalleryModeState] = useState<GalleryPaginationMode>(() => {
    try {
      return localStorage.getItem("forgehub.outputsPaginationMode") === "paged" ? "paged" : "continuous";
    } catch {
      return "continuous";
    }
  });
  const [galleryPageSize, setGalleryPageSizeState] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem("forgehub.outputsPageSize"));
      return (GALLERY_PAGE_SIZES as readonly number[]).includes(raw) ? raw : 100;
    } catch {
      return 100;
    }
  });
  const setGalleryMode = useCallback((mode: GalleryPaginationMode) => {
    setGalleryModeState(mode);
    try {
      localStorage.setItem("forgehub.outputsPaginationMode", mode);
    } catch {
      /* ignore */
    }
    client.saveSettings({ outputs_pagination_mode: mode }).catch(() => {});
  }, [client]);
  const setGalleryPageSize = useCallback((size: number) => {
    setGalleryPageSizeState(size);
    try {
      localStorage.setItem("forgehub.outputsPageSize", String(size));
    } catch {
      /* ignore */
    }
    client.saveSettings({ outputs_page_size: size }).catch(() => {});
  }, [client]);
  const refreshHeroOutputs = useCallback(async () => {
    try {
      const res = await client.listOutputsPage({ limit: 50, offset: 0 });
      if (!mountedRef.current) return;
      setOutputs(res.outputs);
      setOutputsTotal(res.total);
    } catch {
      /* ignore */
    }
  }, [client]);
  const [jobTexts, setJobTexts] = useState<Record<string, string>>({});
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const previewKeyRef = useRef<string | null>(null);
  previewKeyRef.current = previewKey;
  const [heroDims, setHeroDims] = useState<{ w: number; h: number } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [studioInitialWorkflowId, setStudioInitialWorkflowId] = useState<string | null>(null);
  const [settingsInitialSection, setSettingsInitialSection] = useState<SettingsSection | null>(null);
  const [chatEnabled, setChatEnabled] = useState(false);
  const [defaultEnhancerEngine, setDefaultEnhancerEngine] = useState<EnhancerEngine>("qwenvl");
  const [onboarding, setOnboarding] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [appMode, setAppModeState] = useState<AppMode>("workflows");
  const appModeRef = useRef<AppMode>("workflows");
  appModeRef.current = appMode;
  const setAppMode = useCallback((next: AppMode) => {
    if (next === "outputs") setGalleryOpen(false);
    setAppModeState(next);
  }, []);
  const [libraryFilters, setLibraryFilters] = useState<LibraryFilters>(DEFAULT_LIBRARY_FILTERS);
  const [libraryFacets, setLibraryFacets] = useState<LibraryFacetsResponse | null>(null);
  const [editorSources, setEditorSources] = useState<OutputFile[]>([]);
  const [editorActiveKey, setEditorActiveKey] = useState<string | null>(null);
  const [editorSegments, setEditorSegments] = useState<TimelineSegment[]>([]);
  const [editorAudioTrack, setEditorAudioTrack] = useState<EditorAudioTrack | null>(null);
  const [editorTrimDrafts, setEditorTrimDrafts] = useState<Record<string, TrimDraft>>({});
  const [editorExportSettings, setEditorExportSettings] = useState<EditorExportSettings>(
    createDefaultExportSettings
  );
  const [editorActiveProjectId, setEditorActiveProjectId] = useState<string | null>(null);
  const [editorActiveProjectName, setEditorActiveProjectName] = useState("");
  const [editorAutosaveSummary, setEditorAutosaveSummary] = useState<EditorProjectSummary | null>(
    null
  );
  const [editorMissingFilesNotice, setEditorMissingFilesNotice] = useState<string[]>([]);
  const [pendingRestoreProject, setPendingRestoreProject] =
    useState<EditorProjectLoadResponse | null>(null);
  const [uiToast, setUiToast] = useState<{
    message: string;
    showOpenEditor?: boolean;
  } | null>(null);
  const uiToastTimerRef = useRef<number | null>(null);

  const showUiToast = useCallback((message: string, showOpenEditor = false) => {
    if (uiToastTimerRef.current !== null) {
      window.clearTimeout(uiToastTimerRef.current);
    }
    setUiToast({ message, showOpenEditor });
    uiToastTimerRef.current = window.setTimeout(() => {
      setUiToast(null);
      uiToastTimerRef.current = null;
    }, 4500);
  }, []);

  const editorSourceKeys = useMemo(
    () => new Set(editorSources.map(clipKey)),
    [editorSources]
  );

  const addVideosToEditor = useCallback(
    (videos: OutputFile[], opts?: { switchToEditor?: boolean }) => {
      const accepted = videos.filter((v) => !isAudioFile(v.filename));
      if (accepted.length === 0) return;
      const existing = new Set(editorSources.map(clipKey));
      const newCount = accepted.filter((v) => !existing.has(clipKey(v))).length;
      setEditorSources((prev) => {
        const prevSet = new Set(prev.map(clipKey));
        const added = accepted.filter((v) => !prevSet.has(clipKey(v)));
        return added.length > 0 ? [...prev, ...added] : prev;
      });
      if (opts?.switchToEditor) {
        setEditorActiveKey(clipKey(accepted[0]));
        setGalleryOpen(false);
        setLightboxState(null);
        setAppMode("editor");
      } else {
        setEditorActiveKey((prev) => prev ?? clipKey(accepted[0]));
        if (newCount > 0) {
          showUiToast(format(t.editorAddedToast, newCount), true);
        } else {
          showUiToast(t.cardAlreadyInEditor, true);
        }
      }
    },
    [editorSources, setAppMode, showUiToast, t.cardAlreadyInEditor, t.editorAddedToast]
  );

  const openVideosInEditor = useCallback(
    (videos: OutputFile[]) => addVideosToEditor(videos, { switchToEditor: true }),
    [addVideosToEditor]
  );

  const useAudioInEditor = useCallback(
    async (audio: OutputFile) => {
      let dur = audio.duration_s && audio.duration_s > 0 ? audio.duration_s : 0;
      if (dur <= 0) {
        try {
          const res = await client.probeVideos([
            { filename: audio.filename, subfolder: audio.subfolder || "", file_type: "output" },
          ]);
          const first = res.items?.[0];
          if (first && !first.error && first.duration_s > 0) dur = first.duration_s;
        } catch {
          /* ignore */
        }
      }
      setEditorAudioTrack({
        filename: audio.filename,
        subfolder: audio.subfolder || "",
        fileType: "output",
        url: audio.url,
        durationS: dur,
        startOffsetS: 0,
        trimStartS: 0,
        trimEndS: dur > 0 ? dur : null,
        volume: 0.8,
        loop: false,
        fadeInS: 0.3,
        fadeOutS: 0.5,
        duckVideoAudio: 0.35,
      });
      showUiToast(format(t.editorAudioAddedToast, audio.filename), true);
    },
    [client, showUiToast, t.editorAudioAddedToast]
  );

  const applyRestoredEditorProject = useCallback(
    (loaded: EditorProjectLoadResponse, strategy: "replace" | "append") => {
      const resolvedMap = new Map<string, OutputFile>();
      for (const src of loaded.resolved_sources) {
        resolvedMap.set(clipKey(src), src);
      }

      const nextSegs: TimelineSegment[] = [];
      const defaults = createDefaultSegmentEffects();
      for (const s of loaded.project.segments) {
        const k = clipKey({ filename: s.filename, subfolder: s.subfolder || "" });
        const src = resolvedMap.get(k);
        if (!src) continue;
        const startS = Math.max(0, Number(s.start_s || 0));
        const endS =
          typeof s.end_s === "number" && s.end_s > startS ? Number(s.end_s) : startS + 0.05;
        const dir =
          s.direction === "reverse" || s.direction === "boomerang" ? s.direction : "normal";
        const tr = s.transition_out;
        const mKind =
          s.media_kind === "image" || isImageFilename(s.filename) ? "image" : "video";
        const kb =
          s.ken_burns === "zoom_in" ||
          s.ken_burns === "zoom_out" ||
          s.ken_burns === "pan_left" ||
          s.ken_burns === "pan_right"
            ? s.ken_burns
            : "none";
        const txtOv =
          s.text_overlay && typeof s.text_overlay.text === "string" && s.text_overlay.text.trim()
            ? {
                text: s.text_overlay.text,
                position:
                  s.text_overlay.position === "top" || s.text_overlay.position === "center"
                    ? s.text_overlay.position
                    : ("bottom" as const),
                fontSize:
                  typeof s.text_overlay.font_size === "number"
                    ? clamp(s.text_overlay.font_size, 14, 120)
                    : 36,
                color: s.text_overlay.color || "#ffffff",
                bgOpacity:
                  typeof s.text_overlay.bg_opacity === "number"
                    ? clamp(s.text_overlay.bg_opacity, 0, 1)
                    : 0.55,
              }
            : null;
        nextSegs.push({
          id: makeSegmentId(),
          sourceKey: k,
          source: src,
          mediaKind: mKind,
          startS,
          endS,
          mute: Boolean(s.mute),
          speed:
            typeof s.speed === "number" && Number.isFinite(s.speed)
              ? clamp(s.speed, 0.25, 4)
              : defaults.speed,
          direction: dir,
          volume:
            typeof s.volume === "number" && Number.isFinite(s.volume)
              ? clamp(s.volume, 0, 2)
              : defaults.volume,
          fadeInS:
            typeof s.fade_in_s === "number" && Number.isFinite(s.fade_in_s)
              ? Math.max(0, s.fade_in_s)
              : defaults.fadeInS,
          fadeOutS:
            typeof s.fade_out_s === "number" && Number.isFinite(s.fade_out_s)
              ? Math.max(0, s.fade_out_s)
              : defaults.fadeOutS,
          kenBurns: kb,
          textOverlay: txtOv,
          transitionOut:
            tr && tr.type
              ? {
                  type: tr.type,
                  durationS:
                    typeof tr.duration_s === "number" && Number.isFinite(tr.duration_s)
                      ? clamp(tr.duration_s, 0, 5)
                      : 0.5,
                }
              : { ...defaults.transitionOut },
        });
      }

      const restoredAudioRaw = loaded.project.audio_track;
      const restoredAudio: EditorAudioTrack | null =
        restoredAudioRaw && restoredAudioRaw.filename
          ? {
              filename: restoredAudioRaw.filename,
              subfolder: restoredAudioRaw.subfolder || "",
              fileType: restoredAudioRaw.file_type === "input" ? "input" : "output",
              url: client.abs(
                restoredAudioRaw.file_type === "input"
                  ? `/outputs/${encodeURIComponent(restoredAudioRaw.filename)}?type=input`
                  : `/outputs/${encodeURIComponent(restoredAudioRaw.filename)}${
                      restoredAudioRaw.subfolder
                        ? `?subfolder=${encodeURIComponent(restoredAudioRaw.subfolder)}`
                        : ""
                    }`
              ),
              durationS:
                restoredAudioRaw.trim_end_s && restoredAudioRaw.trim_end_s > 0
                  ? restoredAudioRaw.trim_end_s
                  : 0,
              startOffsetS: Math.max(0, Number(restoredAudioRaw.start_offset_s || 0)),
              trimStartS: Math.max(0, Number(restoredAudioRaw.trim_start_s || 0)),
              trimEndS:
                typeof restoredAudioRaw.trim_end_s === "number"
                  ? restoredAudioRaw.trim_end_s
                  : null,
              volume: clamp(Number(restoredAudioRaw.volume ?? 0.8), 0, 2),
              loop: Boolean(restoredAudioRaw.loop),
              fadeInS: Math.max(0, Number(restoredAudioRaw.fade_in_s || 0)),
              fadeOutS: Math.max(0, Number(restoredAudioRaw.fade_out_s || 0)),
              duckVideoAudio: clamp(Number(restoredAudioRaw.duck_video_audio ?? 0.35), 0, 1),
            }
          : null;

      const importedDrafts: Record<string, TrimDraft> = {};
      for (const [k, d] of Object.entries(loaded.project.trim_drafts || {})) {
        importedDrafts[k] = {
          inS: Math.max(0, Number(d.in_s || 0)),
          outS: Math.max(0, Number(d.out_s || 0)),
          mute: Boolean(d.mute),
        };
      }

      if (strategy === "replace") {
        setEditorSources(loaded.resolved_sources);
        setEditorSegments(nextSegs);
        setEditorAudioTrack(restoredAudio);
        setEditorTrimDrafts(importedDrafts);
        const actKey = loaded.project.active_source
          ? clipKey(loaded.project.active_source)
          : null;
        setEditorActiveKey(
          actKey && resolvedMap.has(actKey)
            ? actKey
            : loaded.resolved_sources[0]
            ? clipKey(loaded.resolved_sources[0])
            : null
        );
        setEditorExportSettings({
          ...createDefaultExportSettings(),
          ...(loaded.project.export_settings || {}),
        });
        setEditorActiveProjectId(loaded.source_kind === "draft" ? loaded.project_id ?? null : null);
        setEditorActiveProjectName(loaded.name || loaded.project.project_name || "");
      } else {
        setEditorSources((prev) => {
          const existing = new Set(prev.map(clipKey));
          return [...prev, ...loaded.resolved_sources.filter((s) => !existing.has(clipKey(s)))];
        });
        setEditorSegments((prev) => [...prev, ...nextSegs]);
        setEditorTrimDrafts((prev) => ({ ...importedDrafts, ...prev }));
        setEditorActiveKey((prev) =>
          prev || (loaded.resolved_sources[0] ? clipKey(loaded.resolved_sources[0]) : null)
        );
      }

      setEditorMissingFilesNotice(
        loaded.missing_files.map((m) => (m.subfolder ? `${m.subfolder}/${m.filename}` : m.filename))
      );
      setPendingRestoreProject(null);
      setGalleryOpen(false);
      setLightboxState(null);
      setAppMode("editor");
    },
    [setAppMode]
  );

  const requestRestoreEditorProject = useCallback(
    (loaded: EditorProjectLoadResponse) => {
      if (editorSources.length === 0 && editorSegments.length === 0) {
        applyRestoredEditorProject(loaded, "replace");
        return;
      }
      setPendingRestoreProject(loaded);
    },
    [editorSources.length, editorSegments.length, applyRestoredEditorProject]
  );

  const restoreProjectFromOutput = useCallback(
    async (o: OutputFile) => {
      try {
        const loaded = await client.loadEditorProjectFromOutput(o);
        requestRestoreEditorProject(loaded);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [client, requestRestoreEditorProject]
  );
  const [reindexing, setReindexing] = useState(false);
  const [reindexNotice, setReindexNotice] = useState<string | null>(null);
  const [libraryRefreshToken, setLibraryRefreshToken] = useState(0);
  const updateLibraryFilters = useCallback((patch: Partial<LibraryFilters>) => {
    setLibraryFilters((prev) => ({ ...prev, ...patch }));
  }, []);
  const clearLibraryFilters = useCallback(() => {
    setLibraryFilters((prev) => ({ ...DEFAULT_LIBRARY_FILTERS, sort: prev.sort }));
  }, []);
  const [historyRefreshToken, setHistoryRefreshToken] = useState(0);
  const [historyExternalQuery, setHistoryExternalQuery] = useState<{ q: string; seq: number } | null>(null);
  const historyQuerySeqRef = useRef(0);
  const heroVideoRef = useRef<HTMLVideoElement | null>(null);
  const heroAudioRef = useRef<HTMLAudioElement | null>(null);
  const [outputsHidden, setOutputsHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem("forgehub.outputsHidden") === "1";
    } catch {
      return false;
    }
  });
  const [lightboxState, setLightboxState] = useState<{
    output: OutputFile;
    list: OutputFile[];
    initialJob?: JobRecord | null;
  } | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [dataDirFallback, setDataDirFallback] = useState<{
    requested: string;
    active: string;
    reason: string;
  } | null>(null);
  const [dataDirVersion, setDataDirVersion] = useState(0);
  const [wildcardsOpen, setWildcardsOpen] = useState(false);
  const [wildcardsInitialPrefix, setWildcardsInitialPrefix] = useState("");
  const [wildcardsInitialDraft, setWildcardsInitialDraft] = useState("");
  const [wildcardsVersion, setWildcardsVersion] = useState(0);

  const openLightbox = useCallback(
    (output: OutputFile, list: OutputFile[], initialJob?: JobRecord | null) => {
      heroVideoRef.current?.pause();
      heroAudioRef.current?.pause();
      setLightboxState({ output, list, initialJob: initialJob ?? null });
    },
    []
  );

  const toggleOutputsHidden = () => {
    setOutputsHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("forgehub.outputsHidden", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (next) {
        setGalleryOpen(false);
        setLightboxState(null);
      }
      client.saveSettings({ outputs_hidden: next }).catch(() => {});
      return next;
    });
  };

  const workflow = workflows.find((w) => w.id === selectedId) || null;

  // Hero preview dimensions — reset when the shown output changes so a stale
  // size never flashes on the next image/video.
  const heroKey = previewKey ?? (outputs[0] ? `${outputs[0].subfolder}/${outputs[0].filename}` : "");
  useEffect(() => setHeroDims(null), [heroKey]);

  const bridge = (window as { forgehub?: ForgehubBridge }).forgehub;
  useEffect(() => {
    bridge?.checkForUpdates?.()
      .then((i) => { if (!i.upToDate && !i.error) setUpdate(i); })
      .catch(() => {});
  }, []);

  // Two-note completion chime — Web Audio, no asset needed.
  const playDone = useCallback(() => {
    try {
      const ctx = new AudioContext();
      [660, 990].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.12 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.12 + 0.35);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.12);
        osc.stop(ctx.currentTime + i * 0.12 + 0.4);
      });
    } catch {
      /* audio blocked — ignore */
    }
  }, []);

  const syncActiveJobs = useCallback(async (): Promise<{ jobs: JobRecord[]; batches: BatchRecord[] }> => {
    if (pollInFlightRef.current) return { jobs: [], batches: [] };
    pollInFlightRef.current = true;
    try {
      const [res, batchRes] = await Promise.all([
        client.listJobs({ status: "active", limit: 100 }),
        client.listBatches({ status: "active", limit: 50 }).catch(() => ({ batches: [], total: 0 })),
      ]);
      if (!mountedRef.current) return { jobs: [], batches: [] };
      const current = res.jobs;
      const currentBatches = batchRes.batches;
      const currentIds = new Set(current.map((j) => j.job_id));
      const finishedIds = [...prevActiveIdsRef.current].filter((id) => !currentIds.has(id));
      prevActiveIdsRef.current = currentIds;
      setActiveJobs(current);
      setActiveBatches(currentBatches);

      if (finishedIds.length > 0) {
        const details = await Promise.all(
          finishedIds.map((id) => client.getJob(id).catch(() => null))
        );
        if (!mountedRef.current) return { jobs: current, batches: currentBatches };

        let anySucceeded = false;
        const newOutputs: OutputFile[] = [];
        const errors: string[] = [];

        for (const job of details) {
          if (!job) continue;
          if (job.status === "success") {
            anySucceeded = true;
            newOutputs.push(...job.outputs.filter((o) => o.exists !== false));
            if (job.texts && Object.keys(job.texts).length > 0) {
              const prevDraft = draftsRef.current[job.workflow_id] ?? { values: {}, imageSlots: {}, jobTexts: {} };
              draftsRef.current[job.workflow_id] = { ...prevDraft, jobTexts: job.texts };
              saveStoredDrafts(draftsRef.current);
              if (job.workflow_id === selectedIdRef.current) {
                setJobTexts(job.texts);
              }
            }
          } else if (job.status === "error") {
            errors.push(`${job.workflow_name || job.workflow_id}: ${job.error || "Execution failed"}`);
          }
        }

        if (newOutputs.length > 0) {
          setOutputs((prev) => {
            const seen = new Set(newOutputs.map((o) => `${o.subfolder}/${o.filename}`));
            return [...newOutputs, ...prev.filter((o) => !seen.has(`${o.subfolder}/${o.filename}`))];
          });
          setOutputsTotal((n) => n + newOutputs.length);
          setOutputsRefreshToken((n) => n + 1);
          // Only auto-follow the newest output if the user hasn't pinned another preview.
          if (previewKeyRef.current === null) {
            setPreviewKey(null);
          }
        }
        if (anySucceeded) playDone();
        if (errors.length > 0) setError(errors[errors.length - 1]);
        setHistoryRefreshToken((n) => n + 1);
      }

      return { jobs: current, batches: currentBatches };
    } catch {
      return { jobs: [], batches: [] };
    } finally {
      pollInFlightRef.current = false;
    }
  }, [client, playDone]);

  // Chained setTimeout poller — never overlaps requests even under slow networks or heavy downloads.
  const jobsActive = activeJobs.length > 0 || activeBatches.length > 0;
  useEffect(() => {
    if (!jobsActive) {
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }
    let cancelled = false;
    const schedule = () => {
      pollTimerRef.current = window.setTimeout(async () => {
        if (cancelled) return;
        const { jobs: stillJobs, batches: stillBatches } = await syncActiveJobs();
        if (!cancelled && (stillJobs.length > 0 || stillBatches.length > 0)) {
          schedule();
        }
      }, 2500);
    };
    schedule();
    return () => {
      cancelled = true;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [jobsActive, syncActiveJobs]);

  // Local wall-clock ticker for active job timers.
  useEffect(() => {
    if (!jobsActive) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [jobsActive]);

  // Bootstrap: workflows + settings + output history + reconnect to any active backend jobs.
  useEffect(() => {
    mountedRef.current = true;
    (async () => {
      const [wfRes, settingsRes] = await Promise.allSettled([
        client.listWorkflows(),
        client.getSettings(),
      ]);
      if (!mountedRef.current) return;

      let loadedSettings: ForgeHubSettings | null = null;
      if (settingsRes.status === "fulfilled") {
        const s = settingsRes.value;
        loadedSettings = s;
        setEndpointId(s.runpod_endpoint_id);
        setChatEnabled(Boolean(s.chat_llm_url || s.chat_base_url));
        setDefaultEnhancerEngine(s.enhancer_default_engine === "prompt_assist" ? "prompt_assist" : "qwenvl");
        applyUiPrefsFromSettings(s, { migrateLocalIfEmpty: true });
        if (!s.runpod_api_key_set) setOnboarding(true);
        if (s.data_dir_fallback) {
          setDataDirFallback({
            requested: s.data_dir_requested || s.configured_data_dir || s.cli_data_dir || "",
            active: s.data_dir || s.default_data_dir || "",
            reason: s.data_dir_fallback_reason || "",
          });
        } else {
          setDataDirFallback(null);
        }
      }

      if (wfRes.status === "fulfilled") {
        const list = wfRes.value;
        setWorkflows(list);
        let localLast = "";
        try {
          localLast = (localStorage.getItem("forgehub.lastWorkflowId") || "").trim();
        } catch {
          /* ignore */
        }
        const savedLast = (loadedSettings?.last_workflow_id || "").trim() || localLast;
        const effectiveFavOnly = loadedSettings
          ? Boolean(loadedSettings.favorites_only_default)
          : favoritesOnlyDefault;
        const effectiveFavs = loadedSettings && Array.isArray(loadedSettings.favorite_workflows)
          ? new Set(loadedSettings.favorite_workflows.filter((x): x is string => typeof x === "string" && x.trim().length > 0))
          : favoriteIds;

        setSelectedId((prev) => {
          if (prev && list.some((w) => w.id === prev)) return prev;
          if (savedLast && list.some((w) => w.id === savedLast)) return savedLast;
          if (effectiveFavOnly) {
            const firstFav = list.find((w) => effectiveFavs.has(w.id));
            if (firstFav) return firstFav.id;
          }
          return list[0]?.id || "";
        });
      } else {
        setError(`Backend unreachable: ${wfRes.reason}`);
      }
      (async () => {
        for (let i = 0; i < 6; i++) {
          try {
            const [outsRes, activeRes, batchRes, facetsRes] = await Promise.all([
              client.listOutputsPage({ limit: 50, offset: 0 }),
              client.listJobs({ status: "active", limit: 100 }),
              client.listBatches({ status: "active", limit: 50 }).catch(() => ({ batches: [], total: 0 })),
              client.getLibraryFacets().catch(() => null),
            ]);
            if (!mountedRef.current) return;
            setOutputs(outsRes.outputs);
            setOutputsTotal(outsRes.total);
            if (facetsRes) setLibraryFacets(facetsRes);
            prevActiveIdsRef.current = new Set(activeRes.jobs.map((j) => j.job_id));
            setActiveJobs(activeRes.jobs);
            setActiveBatches(batchRes.batches);
            return;
          } catch {
            await new Promise((r) => window.setTimeout(r, 1000));
          }
        }
      })();
    })();
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [client]);

  const writeDraft = useCallback((wfId: string, patch: Partial<WorkflowDraft>) => {
    if (!wfId) return;
    const prev = draftsRef.current[wfId] ?? { values: {}, imageSlots: {}, jobTexts: {} };
    draftsRef.current[wfId] = {
      values: patch.values ?? prev.values,
      imageSlots: patch.imageSlots ?? prev.imageSlots,
      jobTexts: patch.jobTexts ?? prev.jobTexts,
    };
    saveStoredDrafts(draftsRef.current);
  }, []);

  // On workflow switch (or initial workflow catalog load): apply queued import,
  // or restore the saved per-workflow draft merged with current defaults.
  useEffect(() => {
    if (!selectedId || !workflow) return;

    const pending = pendingImportRef.current;
    if (pending && pending.workflowId === selectedId) {
      pendingImportRef.current = null;
      appliedWfIdRef.current = selectedId;
      writeDraft(selectedId, {
        values: pending.values,
        imageSlots: pending.imageSlots,
        jobTexts: pending.texts,
      });
      setValues(pending.values);
      setImageSlots(pending.imageSlots);
      setJobTexts(pending.texts);
      setError(pending.notice);
      return;
    }

    if (appliedWfIdRef.current === selectedId) {
      const defaults = buildWorkflowDefaults(workflow);
      setValues((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const [k, v] of Object.entries(defaults)) {
          if (next[k] === undefined) {
            next[k] = v;
            changed = true;
          }
        }
        if (changed) writeDraft(selectedId, { values: next });
        return changed ? next : prev;
      });
      return;
    }
    appliedWfIdRef.current = selectedId;
    setRepeatInput("1");

    const restored = restoreWorkflowDraft(workflow, draftsRef.current[selectedId]);
    setValues(restored.values);
    setImageSlots(restored.imageSlots);
    setJobTexts(restored.jobTexts);
    setError("");

    // Quietly prune any local uploaded media from a previous session that no longer exists on disk.
    const slotFiles = Object.values(restored.imageSlots).flat().filter(Boolean);
    const mediaParams: Array<{ key: string; value: string }> = [];
    for (const p of workflow.parameters || []) {
      if ((p.type === "video" || p.type === "audio") && typeof restored.values[p.key] === "string" && restored.values[p.key]) {
        mediaParams.push({ key: p.key, value: String(restored.values[p.key]) });
      }
    }
    const toCheck = [...slotFiles, ...mediaParams.map((m) => m.value)];
    if (toCheck.length > 0) {
      const wfIdAtCheck = selectedId;
      client.checkInputsExist(toCheck).then((existence) => {
        if (!mountedRef.current) return;
        let changed = false;
        const nextSlots: Record<string, string[]> = {};
        for (const [k, list] of Object.entries(restored.imageSlots)) {
          const kept = list.filter((f) => existence[f] !== false);
          if (kept.length !== list.length) changed = true;
          if (kept.length > 0) nextSlots[k] = kept;
        }
        const nextValues = { ...restored.values };
        for (const mp of mediaParams) {
          if (existence[mp.value] === false) {
            delete nextValues[mp.key];
            changed = true;
          }
        }
        if (changed) {
          writeDraft(wfIdAtCheck, { values: nextValues, imageSlots: nextSlots });
          if (selectedIdRef.current === wfIdAtCheck) {
            setValues(nextValues);
            setImageSlots(nextSlots);
          }
        }
      }).catch(() => {});
    }
  }, [selectedId, workflow, client, writeDraft]);

  const setValue = useCallback((key: string, value: unknown) => {
    setValues((prev) => {
      const next = { ...prev, [key]: value };
      const wfId = selectedIdRef.current;
      if (wfId) writeDraft(wfId, { values: next });
      return next;
    });
  }, [writeDraft]);

  const setImageSlotsAndPersist: Dispatch<SetStateAction<Record<string, string[]>>> = useCallback(
    (action) => {
      setImageSlots((prev) => {
        const next = typeof action === "function" ? action(prev) : action;
        const wfId = selectedIdRef.current;
        if (wfId) writeDraft(wfId, { imageSlots: next });
        return next;
      });
    },
    [writeDraft]
  );

  const resetCurrentWorkflow = useCallback(() => {
    if (!workflow) return;
    delete draftsRef.current[workflow.id];
    saveStoredDrafts(draftsRef.current);
    setValues(buildWorkflowDefaults(workflow));
    setImageSlots({});
    setJobTexts({});
    setError("");
  }, [workflow]);

  const handleDataDirChanged = useCallback(async (nextSettings: ForgeHubSettings) => {
    setEndpointId(nextSettings.runpod_endpoint_id);
    applyUiPrefsFromSettings(nextSettings, { forceActive: true });
    if (nextSettings.data_dir_fallback) {
      setDataDirFallback({
        requested: nextSettings.data_dir_requested || nextSettings.configured_data_dir || nextSettings.cli_data_dir || "",
        active: nextSettings.data_dir || nextSettings.default_data_dir || "",
        reason: nextSettings.data_dir_fallback_reason || "",
      });
    } else {
      setDataDirFallback(null);
    }

    setLightboxState(null);
    setPreviewKey(null);
    setEditorSources([]);
    setEditorActiveKey(null);
    setEditorSegments([]);
    setEditorAudioTrack(null);
    setEditorTrimDrafts({});
    setEditorExportSettings(createDefaultExportSettings());
    setEditorActiveProjectId(null);
    setEditorActiveProjectName("");
    setEditorAutosaveSummary(null);
    setEditorMissingFilesNotice([]);
    setPendingRestoreProject(null);
    setJobTexts({});
    setError("");
    setDataDirVersion((n) => n + 1);
    setOutputsRefreshToken((n) => n + 1);
    setLibraryRefreshToken((n) => n + 1);
    setHistoryRefreshToken((n) => n + 1);

    try {
      const list = await client.listWorkflows();
      if (!mountedRef.current) return;
      setWorkflows(list);
      const nextLast = (nextSettings.last_workflow_id || "").trim();
      setSelectedId((prev) => {
        if (nextLast && list.some((w) => w.id === nextLast)) return nextLast;
        if (prev && list.some((w) => w.id === prev)) return prev;
        return list[0]?.id || "";
      });
    } catch {
      /* ignore transient fetch failure */
    }

    await Promise.all([refreshHeroOutputs(), syncActiveJobs()]);

    // Revalidate uploaded input references against the new storage/uploads folder.
    const wfId = selectedIdRef.current;
    const wf = workflows.find((w) => w.id === wfId);
    if (wf) {
      const slotFiles = Object.values(imageSlots).flat().filter(Boolean);
      const mediaParams: Array<{ key: string; value: string }> = [];
      for (const p of wf.parameters || []) {
        if ((p.type === "video" || p.type === "audio") && typeof values[p.key] === "string" && values[p.key]) {
          mediaParams.push({ key: p.key, value: String(values[p.key]) });
        }
      }
      const toCheck = [...slotFiles, ...mediaParams.map((m) => m.value)];
      if (toCheck.length > 0) {
        try {
          const existence = await client.checkInputsExist(toCheck);
          if (!mountedRef.current || selectedIdRef.current !== wfId) return;
          let changed = false;
          const nextSlots: Record<string, string[]> = {};
          for (const [k, list] of Object.entries(imageSlots)) {
            const kept = list.filter((f) => existence[f] !== false);
            if (kept.length !== list.length) changed = true;
            if (kept.length > 0) nextSlots[k] = kept;
          }
          const nextValues = { ...values };
          for (const mp of mediaParams) {
            if (existence[mp.value] === false) {
              delete nextValues[mp.key];
              changed = true;
            }
          }
          if (changed) {
            writeDraft(wfId, { values: nextValues, imageSlots: nextSlots });
            setValues(nextValues);
            setImageSlots(nextSlots);
          }
        } catch {
          /* ignore */
        }
      }
    }
  }, [applyUiPrefsFromSettings, client, imageSlots, refreshHeroOutputs, syncActiveJobs, values, workflows, writeDraft]);

  const handleStorageCleaned = useCallback((nextSettings: ForgeHubSettings) => {
    setEndpointId(nextSettings.runpod_endpoint_id);
    applyUiPrefsFromSettings(nextSettings, { forceActive: true });
    draftsRef.current = {};
    try {
      localStorage.removeItem(DRAFTS_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setValues(buildWorkflowDefaults(workflow));
    setImageSlots({});
    setJobTexts({});
    setRepeatInput("1");
    setOutputs([]);
    setOutputsTotal(0);
    setPreviewKey(null);
    setLightboxState(null);
    setEditorSources([]);
    setEditorActiveKey(null);
    setEditorSegments([]);
    setEditorAudioTrack(null);
    setEditorTrimDrafts({});
    setEditorExportSettings(createDefaultExportSettings());
    setEditorActiveProjectId(null);
    setEditorActiveProjectName("");
    setEditorAutosaveSummary(null);
    setEditorMissingFilesNotice([]);
    setPendingRestoreProject(null);
    setActiveJobs([]);
    setActiveBatches([]);
    prevActiveIdsRef.current = new Set();
    setError("");
    setOutputsRefreshToken((n) => n + 1);
    setLibraryRefreshToken((n) => n + 1);
    setLibraryFacets(null);
    setHistoryRefreshToken((n) => n + 1);
    setDataDirVersion((n) => n + 1);
  }, [applyUiPrefsFromSettings, workflow]);

  const refreshLibraryFacets = useCallback(async () => {
    try {
      const f = await client.getLibraryFacets();
      if (mountedRef.current) setLibraryFacets(f);
    } catch {
      /* ignore */
    }
  }, [client]);

  useEffect(() => {
    void refreshLibraryFacets();
  }, [appMode, outputsRefreshToken, libraryRefreshToken, dataDirVersion, refreshLibraryFacets]);

  useEffect(() => {
    let active = true;
    client
      .listEditorProjects()
      .then((res) => {
        if (active) setEditorAutosaveSummary(res.autosave ?? null);
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      active = false;
    };
  }, [client, dataDirVersion]);

  useEffect(() => {
    if (editorSources.length === 0 && editorSegments.length === 0) return;
    const timer = window.setTimeout(() => {
      const payload = buildEditorProjectPayload({
        projectName:
          editorActiveProjectName || editorExportSettings.output_filename || "Autosave",
        sources: editorSources,
        activeKey: editorActiveKey,
        trimDrafts: editorTrimDrafts,
        segments: editorSegments,
        audioTrack: editorAudioTrack,
        exportSettings: editorExportSettings,
      });
      client
        .saveEditorAutosave(payload)
        .then((summary) => {
          if (mountedRef.current) setEditorAutosaveSummary(summary);
        })
        .catch(() => {
          /* ignore transient autosave errors */
        });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    client,
    editorSources,
    editorActiveKey,
    editorTrimDrafts,
    editorSegments,
    editorAudioTrack,
    editorExportSettings,
    editorActiveProjectName,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
        if (e.key === "1") {
          e.preventDefault();
          setAppMode("workflows");
        } else if (e.key === "2") {
          e.preventDefault();
          setAppMode("outputs");
        } else if (e.key === "3") {
          e.preventDefault();
          setAppMode("editor");
        } else if (e.key === "4") {
          e.preventDefault();
          setAppMode("studio");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setAppMode]);

  const handleReindexLibrary = useCallback(async () => {
    if (reindexing) return;
    setReindexing(true);
    setReindexNotice(null);
    try {
      const res = await client.reindexLibrary(false);
      if (!mountedRef.current) return;
      setLibraryRefreshToken((n) => n + 1);
      await Promise.all([refreshLibraryFacets(), refreshHeroOutputs()]);
      setReindexNotice(format(t.libraryReindexDone, res.total, res.indexed));
      window.setTimeout(() => {
        if (mountedRef.current) setReindexNotice(null);
      }, 4000);
    } catch (e) {
      setError(String(e));
    } finally {
      if (mountedRef.current) setReindexing(false);
    }
  }, [client, reindexing, refreshHeroOutputs, refreshLibraryFacets, t.libraryReindexDone]);

  const toggleOutputFavorite = useCallback(
    async (o: OutputFile): Promise<LibraryItem | null> => {
      const nextFav = !o.is_favorite;
      try {
        const updated = await client.setOutputFavorite(o, nextFav);
        const targetKey = `${o.subfolder}/${o.filename}`;
        setOutputs((prev) =>
          prev.map((it) => (`${it.subfolder}/${it.filename}` === targetKey ? { ...it, is_favorite: updated.is_favorite } : it))
        );
        setLightboxState((prev) => {
          if (!prev) return null;
          const nextOut =
            `${prev.output.subfolder}/${prev.output.filename}` === targetKey
              ? { ...prev.output, is_favorite: updated.is_favorite }
              : prev.output;
          const nextList = prev.list.map((it) =>
            `${it.subfolder}/${it.filename}` === targetKey ? { ...it, is_favorite: updated.is_favorite } : it
          );
          return { ...prev, output: nextOut, list: nextList };
        });
        setOutputsRefreshToken((n) => n + 1);
        setLibraryRefreshToken((n) => n + 1);
        void refreshLibraryFacets();
        return updated;
      } catch (e) {
        setError(String(e));
        return null;
      }
    },
    [client, refreshLibraryFacets]
  );

  const batchFavoriteOutputs = useCallback(
    async (targetItems: OutputFile[], favorite: boolean) => {
      if (!targetItems.length) return;
      try {
        await client.batchSetFavorite(targetItems, favorite);
        const keySet = new Set(targetItems.map((it) => `${it.subfolder}/${it.filename}`));
        setOutputs((prev) =>
          prev.map((it) => (keySet.has(`${it.subfolder}/${it.filename}`) ? { ...it, is_favorite: favorite } : it))
        );
        setLightboxState((prev) => {
          if (!prev) return null;
          const nextOut = keySet.has(`${prev.output.subfolder}/${prev.output.filename}`)
            ? { ...prev.output, is_favorite: favorite }
            : prev.output;
          const nextList = prev.list.map((it) =>
            keySet.has(`${it.subfolder}/${it.filename}`) ? { ...it, is_favorite: favorite } : it
          );
          return { ...prev, output: nextOut, list: nextList };
        });
        setOutputsRefreshToken((n) => n + 1);
        setLibraryRefreshToken((n) => n + 1);
        void refreshLibraryFacets();
      } catch (e) {
        setError(String(e));
      }
    },
    [client, refreshLibraryFacets]
  );

  const saveOutputAnnotations = useCallback(
    async (o: LibraryItem, patch: { notes?: string; tags?: string[] }): Promise<LibraryItem | null> => {
      try {
        const updated = await client.updateOutputAnnotations(o, patch);
        void refreshLibraryFacets();
        return updated;
      } catch (e) {
        setError(String(e));
        return null;
      }
    },
    [client, refreshLibraryFacets]
  );

  const batchUpdateAnnotations = useCallback(
    async (
      targetItems: OutputFile[],
      opts: {
        addTags?: string[];
        removeTags?: string[];
        addCollectionIds?: string[];
        removeCollectionIds?: string[];
        notesMode?: BatchNotesMode;
        notes?: string;
      }
    ) => {
      if (!targetItems.length) return;
      try {
        await client.batchUpdateAnnotations(targetItems, opts);
        void refreshLibraryFacets();
      } catch (e) {
        setError(String(e));
        throw e;
      }
    },
    [client, refreshLibraryFacets]
  );

  const createAndAddBatchCollection = useCallback(
    async (targetItems: OutputFile[], name: string): Promise<string | null> => {
      if (!name.trim()) return null;
      try {
        const col = await client.createCollection(name);
        if (targetItems.length) {
          await client.addItemsToCollection(col.collection_id, targetItems);
        }
        await refreshLibraryFacets();
        return col.collection_id;
      } catch (e) {
        setError(String(e));
        return null;
      }
    },
    [client, refreshLibraryFacets]
  );

  const handleCreateCollection = useCallback(
    async (name: string) => {
      try {
        await client.createCollection(name);
        await refreshLibraryFacets();
      } catch (e) {
        setError(String(e));
      }
    },
    [client, refreshLibraryFacets]
  );

  const handleRenameCollection = useCallback(
    async (id: string, name: string) => {
      try {
        await client.updateCollection(id, name);
        await refreshLibraryFacets();
      } catch (e) {
        setError(String(e));
      }
    },
    [client, refreshLibraryFacets]
  );

  const handleDeleteCollection = useCallback(
    async (id: string) => {
      try {
        await client.deleteCollection(id);
        setLibraryFilters((prev) => (prev.collectionId === id ? { ...prev, collectionId: "" } : prev));
        setLibraryRefreshToken((n) => n + 1);
        await refreshLibraryFacets();
      } catch (e) {
        setError(String(e));
      }
    },
    [client, refreshLibraryFacets]
  );

  const toggleCollectionItem = useCallback(
    async (o: LibraryItem, collectionId: string, add: boolean) => {
      try {
        if (add) await client.addItemsToCollection(collectionId, [o]);
        else await client.removeItemsFromCollection(collectionId, [o]);
        void refreshLibraryFacets();
      } catch (e) {
        setError(String(e));
      }
    },
    [client, refreshLibraryFacets]
  );

  const createAndAddCollection = useCallback(
    async (o: LibraryItem, name: string) => {
      try {
        const col = await client.createCollection(name);
        await client.addItemsToCollection(col.collection_id, [o]);
        setLibraryRefreshToken((n) => n + 1);
        await refreshLibraryFacets();
      } catch (e) {
        setError(String(e));
      }
    },
    [client, refreshLibraryFacets]
  );

  const batchRemoveFromCollection = useCallback(
    async (targetItems: OutputFile[], collectionId: string) => {
      if (!targetItems.length || !collectionId) return;
      try {
        await client.removeItemsFromCollection(collectionId, targetItems);
        void refreshLibraryFacets();
      } catch (e) {
        setError(String(e));
      }
    },
    [client, refreshLibraryFacets]
  );

  const [exportModalState, setExportModalState] = useState<{
    open: boolean;
    scope: "items" | "favorites" | "collection";
    items: OutputFile[];
    collectionId?: string;
  }>({ open: false, scope: "favorites", items: [] });

  const revealOutputFile = useCallback(
    async (o: OutputFile) => {
      try {
        const bridge = (window as { forgehub?: ForgehubBridge }).forgehub;
        const canElectron = typeof bridge?.revealFile === "function";
        const res = await client.revealOutput(o, !canElectron);
        if (canElectron && res.path) {
          await bridge!.revealFile!(res.path);
        }
      } catch (e) {
        setError(String(e));
      }
    },
    [client]
  );

  const openOutputsFolder = useCallback(async () => {
    try {
      const bridge = (window as { forgehub?: ForgehubBridge }).forgehub;
      const canElectron = typeof bridge?.openPath === "function";
      const res = await client.openOutputsDir(!canElectron);
      if (canElectron && res.path) {
        await bridge!.openPath!(res.path);
      }
    } catch (e) {
      setError(String(e));
    }
  }, [client]);

  const renameOutputFile = useCallback(
    async (o: LibraryItem, newName: string): Promise<LibraryItem | null> => {
      const oldKey = `${o.subfolder}/${o.filename}`;
      const updated = await client.renameOutput(o, newName);
      setOutputs((prev) => prev.map((it) => (`${it.subfolder}/${it.filename}` === oldKey ? updated : it)));
      setLightboxState((prev) => {
        if (!prev) return null;
        const matchCurrent = `${prev.output.subfolder}/${prev.output.filename}` === oldKey;
        return {
          ...prev,
          output: matchCurrent ? updated : prev.output,
          list: prev.list.map((it) => (`${it.subfolder}/${it.filename}` === oldKey ? updated : it)),
        };
      });
      void refreshHeroOutputs();
      void refreshLibraryFacets();
      setOutputsRefreshToken((n) => n + 1);
      setHistoryRefreshToken((n) => n + 1);
      return updated;
    },
    [client, refreshHeroOutputs, refreshLibraryFacets]
  );

  const imageParam = (workflow?.parameters || []).find((p) => p.type === "images");
  const audioParam = (workflow?.parameters || []).find((p) => p.type === "audio");
  const videoParam = (workflow?.parameters || []).find((p) => p.type === "video");

  const useAsInput = async (file: File, remoteUrl?: string) => {
    const kind = file.type.startsWith("audio/") ? "audio" : file.type.startsWith("video/") ? "video" : "image";
    try {
      const target = kind === "audio" ? audioParam : kind === "video" ? videoParam : imageParam;
      if (!target) {
        showUiToast(t.editorNoWorkflowInputSlot, false);
        return;
      }
      if (remoteUrl && (kind !== "image" || workflow?.public_endpoint)) {
        if (kind === "image") {
          setImageSlotsAndPersist((prev) => ({
            ...prev,
            [target.key]: [...(prev[target.key] ?? []), remoteUrl].slice(-(target.max ?? 1)),
          }));
        } else {
          setValue(target.key, remoteUrl);
        }
        if (appModeRef.current === "outputs" || appModeRef.current === "editor") {
          setLightboxState(null);
          setAppMode("workflows");
        }
        return;
      }
      const res = await client.uploadImage(file);
      if (kind === "image") {
        setImageSlotsAndPersist((prev) => ({
          ...prev,
          [target.key]: [...(prev[target.key] ?? []), res.filename].slice(-(target.max ?? 1)),
        }));
      } else {
        setValue(target.key, res.filename);
      }
      if (appModeRef.current === "outputs" || appModeRef.current === "editor") {
        setLightboxState(null);
        setAppMode("workflows");
      }
    } catch (e) {
      setError(String(e));
    }
  };

  const cancelJob = useCallback(async (jobId: string) => {
    setCancellingIds((prev) => new Set(prev).add(jobId));
    try {
      await client.cancelExecution(jobId);
      prevActiveIdsRef.current.delete(jobId);
      setActiveJobs((prev) => prev.filter((j) => j.job_id !== jobId));
      setHistoryRefreshToken((n) => n + 1);
    } catch (e) {
      setError(String(e));
    } finally {
      setCancellingIds((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
  }, [client]);

  const cancelAllJobs = useCallback(async () => {
    const ids = activeJobs.map((j) => j.job_id);
    if (!ids.length) return;
    await Promise.all(ids.map((id) => cancelJob(id)));
  }, [activeJobs, cancelJob]);

  const cancelBatch = useCallback(async (batchId: string) => {
    setCancellingBatchIds((prev) => new Set(prev).add(batchId));
    try {
      await client.cancelBatch(batchId, false);
      setActiveBatches((prev) => prev.filter((b) => b.batch_id !== batchId));
      setHistoryRefreshToken((n) => n + 1);
    } catch (e) {
      setError(String(e));
    } finally {
      setCancellingBatchIds((prev) => {
        const next = new Set(prev);
        next.delete(batchId);
        return next;
      });
    }
  }, [client]);

  const importJobToForm = useCallback(async (job: JobRecord) => {
    const targetWf = workflows.find((w) => w.id === job.workflow_id);
    if (!targetWf) {
      setError(format(t.workflowMissingNotice, job.workflow_name || job.workflow_id));
      return;
    }

    const defaults: Record<string, unknown> = {};
    for (const p of targetWf.parameters || []) {
      if (p.default !== undefined && p.default !== null) defaults[p.key] = p.default;
    }
    const merged: Record<string, unknown> = { ...defaults, ...(job.parameters || {}) };

    // Validate previously uploaded media inputs still exist on disk.
    const inputsObj = job.inputs || {};
    const rawImages = Array.isArray(inputsObj.images)
      ? inputsObj.images.map((x) => String(x)).filter(Boolean)
      : [];
    const rawVideo = typeof inputsObj.video === "string" && inputsObj.video ? inputsObj.video : "";

    const mediaParamNames: Array<{ key: string; value: string }> = [];
    for (const p of targetWf.parameters || []) {
      if ((p.type === "video" || p.type === "audio") && typeof merged[p.key] === "string" && merged[p.key]) {
        mediaParamNames.push({ key: p.key, value: String(merged[p.key]) });
      }
    }

    const toCheck = [...rawImages, ...(rawVideo ? [rawVideo] : []), ...mediaParamNames.map((m) => m.value)];
    let existence: Record<string, boolean> = {};
    if (toCheck.length > 0) {
      try {
        existence = await client.checkInputsExist(toCheck);
      } catch {
        existence = {};
      }
    }

    const missing: string[] = [];
    const keptImages: string[] = [];
    for (const img of rawImages) {
      if (existence[img] === false) {
        missing.push(img);
      } else {
        keptImages.push(img);
      }
    }

    const targetImgParam = (targetWf.parameters || []).find((p) => p.type === "images");
    const targetVidParam = (targetWf.parameters || []).find((p) => p.type === "video");
    const imgKey =
      (typeof inputsObj.images_key === "string" && inputsObj.images_key) ||
      targetImgParam?.key ||
      "images";
    const restoredSlots: Record<string, string[]> =
      keptImages.length > 0 && targetImgParam ? { [imgKey]: keptImages } : {};

    if (rawVideo && targetVidParam) {
      if (existence[rawVideo] === false) {
        missing.push(rawVideo);
        delete merged[targetVidParam.key];
      } else {
        merged[targetVidParam.key] = rawVideo;
      }
    }
    for (const mp of mediaParamNames) {
      if (existence[mp.value] === false) {
        if (!missing.includes(mp.value)) missing.push(mp.value);
        delete merged[mp.key];
      }
    }

    const notice = missing.length > 0 ? format(t.missingInputsNotice, missing.join(", ")) : "";
    const restoredTexts = job.texts || {};

    setHistoryOpen(false);
    setAppMode("workflows");
    if (targetWf.id === selectedIdRef.current) {
      writeDraft(targetWf.id, {
        values: merged,
        imageSlots: restoredSlots,
        jobTexts: restoredTexts,
      });
      setValues(merged);
      setImageSlots(restoredSlots);
      setJobTexts(restoredTexts);
      setError(notice);
    } else {
      pendingImportRef.current = {
        workflowId: targetWf.id,
        values: merged,
        imageSlots: restoredSlots,
        texts: restoredTexts,
        notice,
      };
      selectWorkflow(targetWf.id);
    }
  }, [workflows, client, t, writeDraft, selectWorkflow]);

  const PRESETS_NEEDING_IMG2 = new Set([
    "faceswap", "headswap", "eyeswap", "hairswap", "makeupswap", "outfitswap",
    "multiref", "poseswap", "expressionswap", "backgroundswap",
  ]);

  function presetInPrompt(text: string): string | null {
    const m = text.match(/__qwen21\/([a-z0-9_]+)__/i);
    return m ? m[1].toLowerCase() : null;
  }

  const refreshWorkflowsAfterStudio = useCallback(
    async (selectId?: string, openInWorkflowsMode?: boolean) => {
      try {
        const list = await client.listWorkflows();
        if (!mountedRef.current) return;
        setWorkflows(list);
        if (selectId && list.some((w) => w.id === selectId)) {
          selectWorkflow(selectId);
        }
        if (openInWorkflowsMode) {
          setAppMode("workflows");
        }
      } catch (e) {
        setError(String(e));
      }
    },
    [client, selectWorkflow],
  );

  const openInStudio = (workflowId?: string) => {
    setStudioInitialWorkflowId(workflowId ?? null);
    setAppMode("studio");
  };

  const cloneAndOpenInStudio = async (workflowId: string) => {
    try {
      const res = await client.cloneWorkflow(workflowId);
      await refreshWorkflowsAfterStudio(res.meta.id, false);
      setStudioInitialWorkflowId(res.meta.id);
      setAppMode("studio");
    } catch (e) {
      setError(String(e));
    }
  };

  const execute = async () => {
    if (!workflow) return;
    const count = parseRepeatCount(repeatInput);
    if (String(count) !== repeatInput) setRepeatInput(String(count));
    if (batchConfirmThreshold > 0 && count >= batchConfirmThreshold) {
      if (!window.confirm(format(t.batchConfirmPrompt, count, workflow.name || workflow.id))) {
        return;
      }
    }
    setError("");
    setJobTexts({});
    writeDraft(workflow.id, { values, imageSlots, jobTexts: {} });
    try {
      const params: Record<string, unknown> = {};
      const images: string[] = [];
      let video: string | undefined;
      for (const p of workflow.parameters || []) {
        const v = values[p.key];
        if (p.type === "images") {
          images.push(...(imageSlots[p.key] ?? []));
        } else if (p.type === "video") {
          video = String(v ?? "") || undefined;
        } else if (v !== undefined) {
          params[p.key] = v;
        }
      }
      const enhanceKey = firstWithRole(workflow.parameters, "enhancer_toggle")?.key;
      const hasEnhanceParam = enhanceKey !== undefined;
      if (hasEnhanceParam && params[enhanceKey] !== false && params[enhanceKey] !== "off") {
        const chosenEngine =
          (typeof values.enhance_engine === "string" && values.enhance_engine) ||
          (chatEnabled ? defaultEnhancerEngine : "qwenvl");
        if (chosenEngine === "prompt_assist" && chatEnabled) {
          params.enhance_engine = "prompt_assist";
        }
      }
      const preset = presetInPrompt(String(params.prompt ?? ""));
      if (preset && PRESETS_NEEDING_IMG2.has(preset) && images.length < 2) {
        throw new Error(`Il preset "${preset}" richiede 2 immagini (carica anche image2).`);
      }
      await client.executeWorkflow(workflow.id, params, images, video, count);
      await syncActiveJobs();
      setHistoryRefreshToken((n) => n + 1);
    } catch (e) {
      setError(String(e));
      setHistoryRefreshToken((n) => n + 1);
    }
  };

  const activeJobsBarNode = (
    <ActiveJobsBar
      jobs={activeJobs}
      batches={activeBatches}
      now={now}
      cancellingIds={cancellingIds}
      cancellingBatchIds={cancellingBatchIds}
      onCancelJob={(id) => void cancelJob(id)}
      onCancelBatch={(id) => void cancelBatch(id)}
      onCancelAll={() => void cancelAllJobs()}
      onOpenHistory={() => setHistoryOpen(true)}
    />
  );

  return (
    <LangContext.Provider value={{ lang, setLang }}>
    <div className="flex h-full text-text">
      {appMode === "workflows" ? (
        <Sidebar
          mode={appMode}
          onModeChange={setAppMode}
          favoritesCount={libraryFacets?.favorites}
          editorCount={editorSources.length}
          workflows={workflows}
          selectedId={selectedId}
          onSelect={selectWorkflow}
          endpointId={endpointId}
          favoriteIds={favoriteIds}
          onToggleFavorite={toggleFavorite}
          favoritesOnly={favoritesOnly}
          onFavoritesOnlyChange={setFavoritesOnly}
          collapsedGroups={collapsedGroups}
          onToggleGroup={toggleCollapsedGroup}
        />
      ) : appMode === "outputs" ? (
        <LibrarySidebar
          mode={appMode}
          onModeChange={setAppMode}
          endpointId={endpointId}
          editorCount={editorSources.length}
          facets={libraryFacets}
          filters={libraryFilters}
          onUpdateFilters={updateLibraryFilters}
          reindexing={reindexing}
          reindexNotice={reindexNotice}
          onReindex={() => void handleReindexLibrary()}
          onOpenOutputsFolder={() => void openOutputsFolder()}
          onOpenExport={() =>
            setExportModalState({
              open: true,
              scope: libraryFilters.collectionId ? "collection" : "favorites",
              items: [],
              collectionId: libraryFilters.collectionId || undefined,
            })
          }
          onCreateCollection={handleCreateCollection}
          onRenameCollection={handleRenameCollection}
          onDeleteCollection={handleDeleteCollection}
        />
      ) : null}

      {appMode === "studio" ? (
        <WorkflowStudioView
          mode={appMode}
          onModeChange={setAppMode}
          favoritesCount={libraryFacets?.favorites}
          editorCount={editorSources.length}
          client={client}
          workflows={workflows}
          initialWorkflowId={studioInitialWorkflowId}
          onClearInitialWorkflow={() => setStudioInitialWorkflowId(null)}
          onWorkflowsChanged={refreshWorkflowsAfterStudio}
          onOpenComfyCloudSettings={() => {
            setSettingsInitialSection("comfy_cloud");
            setSettingsOpen(true);
          }}
        />
      ) : appMode === "editor" ? (
        <VideoEditorView
          mode={appMode}
          onModeChange={setAppMode}
          favoritesCount={libraryFacets?.favorites}
          client={client}
          endpointId={endpointId}
          sources={editorSources}
          setSources={setEditorSources}
          activeKey={editorActiveKey}
          setActiveKey={setEditorActiveKey}
          segments={editorSegments}
          setSegments={setEditorSegments}
          audioTrack={editorAudioTrack}
          setAudioTrack={setEditorAudioTrack}
          trimDrafts={editorTrimDrafts}
          setTrimDrafts={setEditorTrimDrafts}
          exportSettings={editorExportSettings}
          setExportSettings={setEditorExportSettings}
          activeProjectId={editorActiveProjectId}
          setActiveProjectId={setEditorActiveProjectId}
          activeProjectName={editorActiveProjectName}
          setActiveProjectName={setEditorActiveProjectName}
          autosaveSummary={editorAutosaveSummary}
          missingFilesNotice={editorMissingFilesNotice}
          onDismissMissingFiles={() => setEditorMissingFilesNotice([])}
          onRequestRestoreProject={requestRestoreEditorProject}
          activeJobsCount={activeJobs.length}
          historyOpen={historyOpen}
          onToggleHistory={() => setHistoryOpen((o) => !o)}
          settingsOpen={settingsOpen}
          onOpenSettings={() => { setSettingsInitialSection(null); setSettingsOpen(true); }}
          activeJobsBar={activeJobsBarNode}
          onOutputsChanged={() => {
            void refreshHeroOutputs();
            void refreshLibraryFacets();
            setOutputsRefreshToken((n) => n + 1);
            setLibraryRefreshToken((n) => n + 1);
          }}
          onOpenExport={(targetItems) =>
            setExportModalState({
              open: true,
              scope: "items",
              items: targetItems,
            })
          }
          onRevealInFolder={(o) => void revealOutputFile(o)}
          onViewInOutputs={(targetSub) => {
            updateLibraryFilters({
              ...DEFAULT_LIBRARY_FILTERS,
              subfolder: targetSub || "",
            });
            setAppMode("outputs");
          }}
          canUseImageInWorkflow={!!imageParam}
          canUseVideoInWorkflow={!!videoParam}
          onUseFileAsInput={(file) => useAsInput(file)}
          onNotify={(msg) => showUiToast(msg, false)}
        />
      ) : appMode === "outputs" ? (
        <OutputsLibraryView
          client={client}
          facets={libraryFacets}
          filters={libraryFilters}
          onUpdateFilters={updateLibraryFilters}
          onClearFilters={clearLibraryFilters}
          paginationMode={galleryMode}
          pageSize={galleryPageSize}
          refreshToken={outputsRefreshToken + libraryRefreshToken}
          cacheVersion={historyRefreshToken + dataDirVersion * 10000}
          mediaHidden={outputsHidden}
          onToggleMediaHidden={toggleOutputsHidden}
          activeJobsCount={activeJobs.length}
          historyOpen={historyOpen}
          onToggleHistory={() => setHistoryOpen((o) => !o)}
          settingsOpen={settingsOpen}
          onOpenSettings={() => { setSettingsInitialSection(null); setSettingsOpen(true); }}
          lightboxOpen={!!lightboxState}
          canReference={!!(imageParam || audioParam || videoParam)}
          referenceKinds={{ image: !!imageParam, audio: !!audioParam, video: !!videoParam }}
          canUsePrompt={hasRole(workflow?.parameters, "primary_prompt")}
          onUseAsInput={useAsInput}
          onImportJob={(job) => void importJobToForm(job)}
          onUsePromptOnly={(text) => {
            setValue("prompt", text);
            setLightboxState(null);
            setAppMode("workflows");
          }}
          onPreviewOutput={(output, list, job) => openLightbox(output, list, job)}
          onToggleFavorite={toggleOutputFavorite}
          onBatchFavorite={batchFavoriteOutputs}
          onSaveAnnotations={saveOutputAnnotations}
          onBatchAnnotations={batchUpdateAnnotations}
          onToggleCollectionItem={toggleCollectionItem}
          onCreateAndAddCollection={createAndAddCollection}
          onCreateAndAddBatchCollection={createAndAddBatchCollection}
          onBatchRemoveFromCollection={batchRemoveFromCollection}
          onDelete={async (o) => {
            await client.deleteOutput(o);
            const k = `${o.subfolder}/${o.filename}`;
            setOutputs((prev) => prev.filter((item) => `${item.subfolder}/${item.filename}` !== k));
            setLightboxState((prev) =>
              prev ? { ...prev, list: prev.list.filter((item) => `${item.subfolder}/${item.filename}` !== k) } : null
            );
          }}
          onDeleteJob={async (jobId) => {
            await client.deleteJob(jobId, false);
            setHistoryRefreshToken((n) => n + 1);
          }}
          onCancelJob={cancelJob}
          onOpenInHistory={(jobId) => {
            setLightboxState(null);
            historyQuerySeqRef.current += 1;
            setHistoryExternalQuery({ q: jobId ?? "", seq: historyQuerySeqRef.current });
            setHistoryOpen(true);
          }}
          onRevealInFolder={(o) => void revealOutputFile(o)}
          onRenameOutput={renameOutputFile}
          onOpenExport={(targetItems) =>
            setExportModalState({
              open: true,
              scope: targetItems.length > 0 ? "items" : "favorites",
              items: targetItems,
              collectionId: libraryFilters.collectionId || undefined,
            })
          }
          editorSourceKeys={editorSourceKeys}
          onAddVideosToEditor={(videos) => addVideosToEditor(videos, { switchToEditor: false })}
          onEditVideos={openVideosInEditor}
          onUseAudioInEditor={(audio) => void useAudioInEditor(audio)}
          onRestoreEditorProject={restoreProjectFromOutput}
          onNotify={(msg) => showUiToast(msg, false)}
          onChanged={() => {
            void refreshHeroOutputs();
            void refreshLibraryFacets();
            setOutputsRefreshToken((n) => n + 1);
            setLibraryRefreshToken((n) => n + 1);
            setHistoryRefreshToken((n) => n + 1);
          }}
          activeJobsBar={activeJobsBarNode}
        />
      ) : (
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="flex items-center justify-between border-b border-border bg-panel/70 px-6 py-3.5 backdrop-blur-md">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="truncate text-[15px] font-bold tracking-tight">
                {workflow ? workflow.name : "Select a workflow"}
              </div>
              {workflow?.is_custom && (
                <button
                  type="button"
                  onClick={() => openInStudio(workflow.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/20"
                >
                  <Wrench size={11} /> {t.studioEditMeta}
                </button>
              )}
              {workflow && !workflow.is_custom && workflow.provider !== "comfy_cloud" && (
                <button
                  type="button"
                  onClick={() => void cloneAndOpenInStudio(workflow.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[11px] font-semibold text-muted transition-colors hover:border-border-strong hover:text-text"
                >
                  <Copy size={11} /> {t.studioCloneToCustom}
                </button>
              )}
            </div>
            {workflow?.description && (
              <div className="mt-0.5 truncate text-[12px] text-muted">{workflow.description}</div>
            )}
          </div>
          <div className="flex items-center gap-2">
            {([
              { id: "outputs-visibility", icon: outputsHidden ? <EyeOff size={17} /> : <Eye size={17} />, title: outputsHidden ? t.showOutputs : t.hideOutputs, active: outputsHidden, onClick: toggleOutputsHidden },
              { id: "jobs-history", icon: <History size={17} />, title: t.jobsHistory, active: historyOpen, badge: activeJobs.length > 0 ? activeJobs.length : undefined, onClick: () => setHistoryOpen((o) => !o) },
              { id: "gallery", icon: <Images size={17} />, title: t.outputsTitle, active: galleryOpen, onClick: () => setGalleryOpen((o) => !o) },
              {
                id: "wildcards",
                icon: <Braces size={17} />,
                title: t.wildcardsManager,
                active: wildcardsOpen,
                onClick: () => {
                  const wp = firstWithRole(workflow?.parameters, "primary_prompt")?.wildcard_prefix || "";
                  setWildcardsInitialPrefix(wp);
                  setWildcardsInitialDraft("");
                  setWildcardsOpen(true);
                },
              },
              { id: "chat", icon: <MessageSquare size={17} />, title: t.promptAssist, active: chatOpen, onClick: () => setChatOpen((o) => !o) },
              { id: "settings", icon: <Settings size={17} />, title: t.settings, active: settingsOpen, onClick: () => { setSettingsInitialSection(null); setSettingsOpen(true); } },
            ]).map((b) => (
              <button
                key={b.id}
                onClick={b.onClick}
                title={b.title}
                aria-label={b.title}
                aria-pressed={b.active}
                className={`relative rounded-lg border p-2.5 transition-all duration-150 ${
                  b.active
                    ? "border-accent/60 bg-accent/10 text-accent shadow-[0_0_14px_rgb(124_92_255/0.18)]"
                    : "border-border bg-panel text-muted hover:border-border-strong hover:bg-panel-hover hover:text-text"
                }`}
              >
                {b.icon}
                {"badge" in b && b.badge !== undefined && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 font-mono text-[9px] font-bold text-white">
                    {b.badge}
                  </span>
                )}
              </button>
            ))}
            {workflow?.price_hint && (
              <span className="rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[11px] tabular-nums text-muted" title="Per-use price (RunPod Public Endpoint)">
                {workflow.price_hint}
              </span>
            )}
            <button
              type="button"
              onClick={resetCurrentWorkflow}
              disabled={!workflow}
              title={t.resetDefaultsTitle}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-panel px-3 py-2 text-[12px] font-medium text-muted transition-all duration-150 hover:border-border-strong hover:bg-panel-hover hover:text-text disabled:cursor-default disabled:opacity-40"
            >
              <RotateCcw size={13} />
              {t.resetDefaults}
            </button>
            <div
              title={t.repeatCountTitle}
              className="flex items-stretch overflow-hidden rounded-lg border border-border bg-panel text-[12px] text-muted focus-within:border-accent"
            >
              <button
                type="button"
                onClick={() => {
                  setRepeatInput("");
                  repeatInputRef.current?.focus();
                }}
                title={`${t.cancel} / 1`}
                aria-label={`${t.cancel} / 1`}
                className="flex items-center justify-center px-1.5 text-faint transition-colors hover:bg-panel-hover hover:text-text"
              >
                <X size={11} />
              </button>
              <input
                ref={repeatInputRef}
                type="text"
                inputMode="numeric"
                value={repeatInput}
                placeholder="1"
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").slice(0, 3);
                  if (digits === "") {
                    setRepeatInput("");
                    return;
                  }
                  const n = parseInt(digits, 10);
                  setRepeatInput(n > 500 ? "500" : digits);
                }}
                onBlur={() => setRepeatInput(String(parseRepeatCount(repeatInput)))}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    stepRepeatCount(1);
                  } else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    stepRepeatCount(-1);
                  } else if (e.key === "Enter") {
                    setRepeatInput(String(parseRepeatCount(repeatInput)));
                  }
                }}
                aria-label={t.repeatCountTitle}
                className="w-10 bg-transparent py-1.5 pr-1 text-right font-mono text-[12px] font-semibold tabular-nums text-text placeholder:text-faint outline-none"
              />
              <div className="flex flex-col border-l border-border bg-bg-elev/80">
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={parseRepeatCount(repeatInput) >= 500}
                  onClick={() => stepRepeatCount(1)}
                  aria-label="Increase repetitions"
                  className="flex flex-1 items-center justify-center px-1.5 text-muted transition-colors hover:bg-panel-hover hover:text-text disabled:opacity-30"
                >
                  <ChevronUp size={11} />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={parseRepeatCount(repeatInput) <= 1}
                  onClick={() => stepRepeatCount(-1)}
                  aria-label="Decrease repetitions"
                  className="flex flex-1 items-center justify-center border-t border-border/70 px-1.5 text-muted transition-colors hover:bg-panel-hover hover:text-text disabled:opacity-30"
                >
                  <ChevronDown size={11} />
                </button>
              </div>
            </div>
            <button
              onClick={execute}
              disabled={!workflow}
              className="ml-1 flex items-center gap-2 rounded-lg bg-gradient-to-b from-accent-hover to-accent px-5 py-2 text-[13px] font-bold text-white shadow-[0_1px_0_rgb(255_255_255/0.18)_inset,0_4px_18px_rgb(124_92_255/0.35)] transition-all duration-150 hover:shadow-[0_1px_0_rgb(255_255_255/0.25)_inset,0_6px_26px_rgb(124_92_255/0.5)] hover:brightness-110 active:scale-[0.98] disabled:cursor-default disabled:opacity-50 disabled:shadow-none"
            >
              <Play size={14} />
              {t.execute}
            </button>
          </div>
        </header>

        {/* Fallback warning banner — appears when configured/--data-dir folder is unavailable */}
        {dataDirFallback && (
          <div className="flex items-center justify-between gap-3 border-b border-warning/40 bg-warning/10 px-6 py-2 text-[12px] text-warning backdrop-blur-md">
            <span className="flex min-w-0 items-center gap-2">
              <AlertTriangle size={14} className="shrink-0" />
              <span className="min-w-0 truncate">
                {format(t.dataDirFallbackBanner, dataDirFallback.requested, dataDirFallback.active)}
                {dataDirFallback.reason ? ` (${dataDirFallback.reason})` : ""}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <button
                onClick={() => {
                  setSettingsInitialSection("storage");
                  setSettingsOpen(true);
                }}
                className="rounded-md border border-warning/50 bg-warning/15 px-2.5 py-1 text-[10px] font-semibold text-warning transition-colors hover:bg-warning/25"
              >
                {t.dataDirOpenSettings}
              </button>
              <button onClick={() => setDataDirFallback(null)} className="rounded p-1 text-warning/70 transition-colors hover:text-warning">
                <X size={12} />
              </button>
            </span>
          </div>
        )}

        {/* Update banner — appears when a newer GitHub release exists */}
        {update && (
          <div className="flex items-center justify-between border-b border-border bg-accent/10 px-6 py-2 text-[12px] backdrop-blur-md">
            <span className="flex items-center gap-2 text-accent-hover">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              {format(t.updateAvailable, update.latest)}
            </span>
            <span className="flex items-center gap-2">
              <button
                onClick={() => bridge?.openExternal?.(update.downloadUrl ?? update.releaseUrl ?? "")}
                className="rounded-md border border-accent/50 bg-accent/15 px-2.5 py-1 text-[10px] font-semibold text-accent-hover transition-colors hover:bg-accent/25"
              >
                {t.updateDownload}
              </button>
              <button
                onClick={() => bridge?.openExternal?.(update.releaseUrl ?? "")}
                className="rounded-md border border-border px-2.5 py-1 text-[10px] font-medium text-muted transition-colors hover:text-text"
              >
                {t.updateDetails}
              </button>
              <button onClick={() => setUpdate(null)} className="rounded p-1 text-faint transition-colors hover:text-text">
                <X size={12} />
              </button>
            </span>
          </div>
        )}

        {/* Active jobs & batches — individual rows with phase, progress & per-job cancellation */}
        {activeJobsBarNode}

        {/* Main */}
        <main className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto flex max-w-[1440px] items-start gap-6">
            {/* Latest output hero + recent filmstrip — fills the left gutter */}
            {!outputsHidden && (
            <aside className="sticky top-0 hidden w-[460px] shrink-0 xl:block 2xl:w-[540px]">
              <div className="rounded-xl border border-border bg-panel p-3 shadow-[var(--shadow-panel)]">
                <div className="mb-2 flex items-center justify-between px-1">
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    <span className="h-3 w-[3px] rounded-full bg-gradient-to-b from-accent to-magenta" />
                    {t.outputsTitle}
                  </div>
                  <button
                    onClick={() => setGalleryOpen(true)}
                    className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[10px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text"
                  >
                    <Images size={11} />
                    {t.library}
                  </button>
                </div>
                {outputs.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border py-14 text-center text-[11px] leading-relaxed text-faint whitespace-pre-line">
                    {t.outputsEmpty}
                  </div>
                ) : (
                  <>
                    {(() => {
                      const hero = outputs.find((o) => `${o.subfolder}/${o.filename}` === previewKey) ?? outputs[0];
                      const heroVideo = isVideoFile(hero.filename);
                      const heroAudio = isAudioFile(hero.filename);
                      return (
                        <div className="overflow-hidden rounded-lg border border-border bg-bg">
                          {heroVideo ? (
                            <div className="group relative">
                              <video
                                ref={heroVideoRef}
                                key={heroKey}
                                src={hero.url}
                                poster={hero.thumb}
                                preload="metadata"
                                controls
                                onLoadedMetadata={(e) => setHeroDims({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight })}
                                className="max-h-[68vh] w-full object-contain"
                              />
                              <button
                                type="button"
                                onClick={() => openLightbox(hero, outputs)}
                                title={t.openViewer}
                                aria-label={t.openViewer}
                                className="absolute right-2 top-2 rounded-lg border border-border/80 bg-black/65 p-1.5 text-white/85 opacity-0 backdrop-blur-sm transition-all hover:border-accent/60 hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
                              >
                                <Maximize2 size={14} />
                              </button>
                            </div>
                          ) : heroAudio ? (
                            <div className="group relative flex h-40 w-full flex-col items-center justify-center gap-2 text-muted">
                              <Music size={22} />
                              <audio ref={heroAudioRef} src={hero.url} controls className="w-4/5" />
                              <button
                                type="button"
                                onClick={() => openLightbox(hero, outputs)}
                                title={t.openViewer}
                                aria-label={t.openViewer}
                                className="absolute right-2 top-2 rounded-lg border border-border/80 bg-black/65 p-1.5 text-white/85 opacity-0 backdrop-blur-sm transition-all hover:border-accent/60 hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
                              >
                                <Maximize2 size={14} />
                              </button>
                            </div>
                          ) : (
                            <button onClick={() => openLightbox(hero, outputs)} title={hero.filename} className="block w-full cursor-zoom-in">
                              <img src={hero.url} alt={hero.filename} onLoad={(e) => setHeroDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} className="max-h-[68vh] w-full object-contain" />
                            </button>
                          )}
                          <div className="flex items-center gap-2 border-t border-border/60 bg-panel/60 px-2.5 py-1.5">
                            <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-muted">{hero.filename}</span>
                            {heroDims && (
                              <span className="shrink-0 rounded border border-border bg-bg-elev px-1 py-0.5 font-mono text-[10px] tabular-nums text-muted">{heroDims.w}×{heroDims.h}</span>
                            )}
                            <button
                              type="button"
                              onClick={() => openLightbox(hero, outputs)}
                              title={t.openViewer}
                              aria-label={t.openViewer}
                              className="rounded p-1 text-muted transition-colors hover:text-accent"
                            >
                              <Maximize2 size={12} />
                            </button>
                            <a
                              href={hero.url}
                              download={hero.filename}
                              onClick={(e) => e.stopPropagation()}
                              title={t.download}
                              className="rounded p-1 text-muted transition-colors hover:text-accent"
                            >
                              <Download size={12} />
                            </a>
                          </div>
                        </div>
                      );
                    })()}
                    {outputs.length > 1 && (
                      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
                        {outputs.slice(0, 8).map((o) => {
                          const k = `${o.subfolder}/${o.filename}`;
                          const active = k === (previewKey ?? `${outputs[0].subfolder}/${outputs[0].filename}`);
                          return (
                            <button
                              key={k}
                              onClick={() => setPreviewKey(k)}
                              title={o.filename}
                              className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-md border bg-bg transition-all duration-150 ${
                                active
                                  ? "border-accent ring-1 ring-accent shadow-[0_0_10px_rgb(124_92_255/0.35)]"
                                  : "border-border opacity-70 hover:opacity-100 hover:border-border-strong"
                              }`}
                            >
                              <OutputThumb output={o} compact />
                            </button>
                          );
                        })}
                        {Math.max(outputsTotal, outputs.length) > 8 && (
                          <button
                            onClick={() => setGalleryOpen(true)}
                            title={t.library}
                            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-dashed border-border text-[10px] font-semibold text-muted transition-colors hover:border-accent/60 hover:text-accent"
                          >
                            +{Math.max(outputsTotal, outputs.length) - 8}
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </aside>
            )}

            <div className="mx-auto w-full min-w-0 max-w-3xl space-y-5">
              {error && (
                <div className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-[13px] text-danger shadow-[var(--shadow-panel)]" style={{ animation: "fh-fade-up .25s ease-out" }}>
                  {error}
                </div>
              )}
              {workflow && (
                <RecipeForm
                  client={client}
                  workflowId={workflow.id}
                  parameters={workflow.parameters || []}
                  values={values}
                  setValue={setValue}
                  imageSlots={imageSlots}
                  setImageSlots={setImageSlotsAndPersist}
                  onError={setError}
                  jobTexts={jobTexts}
                  mediaHidden={outputsHidden}
                  onImportJob={(job) => void importJobToForm(job)}
                  onOpenHistory={() => setHistoryOpen(true)}
                  dataDirVersion={dataDirVersion}
                  wildcardsVersion={wildcardsVersion}
                  chatEnabled={chatEnabled}
                  defaultEnhancerEngine={defaultEnhancerEngine}
                  onOpenLlmSettings={() => {
                    setSettingsInitialSection("llm");
                    setSettingsOpen(true);
                  }}
                  onOpenWildcards={(prefix) => {
                    setWildcardsInitialPrefix(prefix || "");
                    setWildcardsInitialDraft("");
                    setWildcardsOpen(true);
                  }}
                  onSaveSelectionAsWildcard={(selectedText, prefix) => {
                    setWildcardsInitialPrefix(prefix || "");
                    setWildcardsInitialDraft(selectedText);
                    setWildcardsOpen(true);
                  }}
                />
              )}
              {!workflow && !error && (
                <div className="py-20 text-center text-[13px] text-muted">{t.loadingWorkflows}</div>
              )}
            </div>
          </div>
        </main>
        </div>
      )}

      <JobsHistoryDrawer
        client={client}
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        workflows={workflows}
        mediaHidden={outputsHidden}
        onToggleMediaHidden={toggleOutputsHidden}
        onImportJob={(job) => void importJobToForm(job)}
        onPreviewOutput={(output, list, job) => openLightbox(output, list, job)}
        onCancelJob={cancelJob}
        refreshToken={historyRefreshToken}
        lightboxOpen={!!lightboxState}
        externalQuery={historyExternalQuery}
      />

      <OutputsGallery
        client={client}
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        paginationMode={galleryMode}
        pageSize={galleryPageSize}
        refreshToken={outputsRefreshToken}
        mediaHidden={outputsHidden}
        onToggleMediaHidden={toggleOutputsHidden}
        canReference={!!(imageParam || audioParam || videoParam)}
        referenceKinds={{ image: !!imageParam, audio: !!audioParam, video: !!videoParam }}
        onUseAsInput={useAsInput}
        onPreviewOutput={(output, list, job) => openLightbox(output, list, job)}
        onExpandToLibrary={() => {
          setGalleryOpen(false);
          setAppMode("outputs");
        }}
        editorSourceKeys={editorSourceKeys}
        canUsePrompt={hasRole(workflow?.parameters, "primary_prompt")}
        onAddVideosToEditor={(videos) => addVideosToEditor(videos, { switchToEditor: false })}
        onEditVideos={openVideosInEditor}
        onUseAudioInEditor={(audio) => void useAudioInEditor(audio)}
        onRestoreEditorProject={restoreProjectFromOutput}
        onToggleFavorite={async (o) => {
          await toggleOutputFavorite(o);
        }}
        onImportJob={async (job) => {
          setGalleryOpen(false);
          await importJobToForm(job);
        }}
        onUsePromptOnly={(text) => {
          setValue("prompt", text);
        }}
        onRevealInFolder={(o) => void revealOutputFile(o)}
        onDeleteJob={async (jobId) => {
          await client.deleteJob(jobId, false);
          setHistoryRefreshToken((n) => n + 1);
        }}
        onOpenInHistory={(jobId) => {
          setGalleryOpen(false);
          historyQuerySeqRef.current += 1;
          setHistoryExternalQuery({ q: jobId ?? "", seq: historyQuerySeqRef.current });
          setHistoryOpen(true);
        }}
        onOpenExport={(targetItems) =>
          setExportModalState({
            open: true,
            scope: targetItems.length > 0 ? "items" : "favorites",
            items: targetItems,
          })
        }
        onNotify={(msg) => showUiToast(msg, false)}
        onDelete={(o) => client.deleteOutput(o)}
        onChanged={() => {
          void refreshHeroOutputs();
          void refreshLibraryFacets();
          setLibraryRefreshToken((n) => n + 1);
          setHistoryRefreshToken((n) => n + 1);
        }}
      />

      <OutputLightbox
        client={client}
        output={outputsHidden ? null : (lightboxState?.output ?? null)}
        outputs={lightboxState?.list ?? outputs}
        initialJob={lightboxState?.initialJob ?? null}
        onClose={() => setLightboxState(null)}
        onNavigate={(next) =>
          setLightboxState((prev) => {
            if (!prev) return null;
            const nk = `${next.subfolder}/${next.filename}`;
            const keepJob =
              prev.initialJob &&
              prev.initialJob.outputs.some((o) => `${o.subfolder}/${o.filename}` === nk)
                ? prev.initialJob
                : null;
            return { ...prev, output: next, initialJob: keepJob };
          })
        }
        canReference={!!(imageParam || audioParam || videoParam)}
        referenceKinds={{ image: !!imageParam, audio: !!audioParam, video: !!videoParam }}
        canUsePrompt={hasRole(workflow?.parameters, "primary_prompt")}
        onUseAsInput={useAsInput}
        onImportJob={async (job) => {
          setLightboxState(null);
          setGalleryOpen(false);
          await importJobToForm(job);
        }}
        onUsePromptOnly={(text) => {
          setValue("prompt", text);
          if (appModeRef.current === "outputs") {
            setLightboxState(null);
            setAppMode("workflows");
          }
        }}
        onCancelJob={cancelJob}
        onRevealInFolder={(o) => void revealOutputFile(o)}
        onEditVideo={(o) => openVideosInEditor([o])}
        onRestoreEditorProject={restoreProjectFromOutput}
        onToggleFavorite={async (o) => {
          await toggleOutputFavorite(o);
        }}
        onDelete={async (o) => {
          await client.deleteOutput(o);
          const k = `${o.subfolder}/${o.filename}`;
          setOutputs((prev) => prev.filter((item) => `${item.subfolder}/${item.filename}` !== k));
          setLightboxState((prev) =>
            prev ? { ...prev, list: prev.list.filter((item) => `${item.subfolder}/${item.filename}` !== k) } : null
          );
        }}
        onDeleteJob={async (jobId) => {
          await client.deleteJob(jobId, false);
          setHistoryRefreshToken((n) => n + 1);
        }}
        onOpenInHistory={(jobId) => {
          setLightboxState(null);
          setGalleryOpen(false);
          historyQuerySeqRef.current += 1;
          setHistoryExternalQuery({ q: jobId ?? "", seq: historyQuerySeqRef.current });
          setHistoryOpen(true);
        }}
        onChanged={() => {
          void refreshHeroOutputs();
          void refreshLibraryFacets();
          setOutputsRefreshToken((n) => n + 1);
          setLibraryRefreshToken((n) => n + 1);
          setHistoryRefreshToken((n) => n + 1);
        }}
        cacheVersion={historyRefreshToken + dataDirVersion * 10000}
      />

      <ChatDrawer
        client={client}
        workflowId={selectedId}
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        onInsertPrompt={
          hasRole(workflow?.parameters, "primary_prompt")
            ? (text) => setValue("prompt", text)
            : undefined
        }
      />

      {onboarding && <OnboardingWizard client={client} onDone={() => setOnboarding(false)} />}

      <SettingsDialog
        client={client}
        open={settingsOpen}
        initialSection={settingsInitialSection}
        onClose={() => setSettingsOpen(false)}
        onSaved={(epId, s) => {
          setEndpointId(epId);
          if (s) {
            setChatEnabled(Boolean(s.chat_llm_url || s.chat_base_url));
            setDefaultEnhancerEngine(s.enhancer_default_engine === "prompt_assist" ? "prompt_assist" : "qwenvl");
          }
        }}
        onDataDirChanged={(s) => void handleDataDirChanged(s)}
        onStorageCleaned={handleStorageCleaned}
        galleryMode={galleryMode}
        onGalleryModeChange={setGalleryMode}
        galleryPageSize={galleryPageSize}
        onGalleryPageSizeChange={setGalleryPageSize}
        batchConfirmThreshold={batchConfirmThreshold}
        onBatchConfirmThresholdChange={setBatchConfirmThreshold}
        favoritesOnlyDefault={favoritesOnlyDefault}
        onFavoritesOnlyDefaultChange={setFavoritesOnlyDefault}
      />

      <WildcardManagerModal
        client={client}
        open={wildcardsOpen}
        onClose={() => {
          setWildcardsOpen(false);
          setWildcardsInitialDraft("");
        }}
        initialPrefix={wildcardsInitialPrefix}
        initialDraftText={wildcardsInitialDraft}
        onInsertInPrompt={
          hasRole(workflow?.parameters, "primary_prompt")
            ? (token) => {
                const promptKey = primaryPromptKey(workflow?.parameters);
                const cur = String(values[promptKey] ?? "");
                const sep = cur && !/\s$/.test(cur) ? " " : "";
                setValue(promptKey, `${cur}${sep}${token}`);
                setWildcardsOpen(false);
              }
            : undefined
        }
        onChanged={() => setWildcardsVersion((n) => n + 1)}
        onOpenLlmSettings={() => {
          setWildcardsOpen(false);
          setSettingsInitialSection("llm");
          setSettingsOpen(true);
        }}
      />

      <ExportMediaModal
        open={exportModalState.open}
        client={client}
        initialScope={exportModalState.scope}
        selectedItems={exportModalState.items}
        favoritesCount={libraryFacets?.favorites ?? 0}
        collections={libraryFacets?.collections ?? []}
        initialCollectionId={exportModalState.collectionId}
        onClose={() => setExportModalState((prev) => ({ ...prev, open: false }))}
      />

      <RestoreProjectConfirmModal
        pending={pendingRestoreProject}
        onConfirm={(strategy) => {
          if (pendingRestoreProject) {
            applyRestoredEditorProject(pendingRestoreProject, strategy);
          }
        }}
        onCancel={() => setPendingRestoreProject(null)}
      />

      {uiToast && (
        <div
          style={{ animation: "fh-fade-up .15s ease-out" }}
          className="fixed bottom-5 right-5 z-[80] flex items-center gap-2.5 rounded-xl border border-accent/50 bg-panel/95 px-3.5 py-2 text-[12px] text-text shadow-[var(--shadow-pop)] backdrop-blur-md"
        >
          <Check size={14} className="shrink-0 text-emerald-400" />
          <span>{uiToast.message}</span>
          {uiToast.showOpenEditor && (
            <button
              type="button"
              onClick={() => {
                setUiToast(null);
                setGalleryOpen(false);
                setLightboxState(null);
                setAppMode("editor");
              }}
              className="inline-flex items-center gap-1 rounded-md border border-accent/60 bg-accent/20 px-2 py-0.5 text-[11px] font-semibold text-accent-hover transition-colors hover:bg-accent/30"
            >
              <Scissors size={11} />
              <span>{t.editorOpenNow}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setUiToast(null)}
            className="rounded p-0.5 text-muted hover:text-text"
          >
            <X size={12} />
          </button>
        </div>
      )}
    </div>
    </LangContext.Provider>
  );
}
