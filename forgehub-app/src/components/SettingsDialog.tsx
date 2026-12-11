import {
  AlertTriangle,
  Cloud,
  FolderOpen,
  HardDrive,
  MessageSquare,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  DataDirSource,
  EnhancerEngine,
  ForgeHubClient,
  ForgeHubSettings,
  ForgehubBridge,
  RunpodEndpoint,
  StorageCleanupSummary,
  UpdateInfo,
} from "../api";
import { LANGUAGES, Language, format, useLang, useT } from "../i18n";
import { formatBytes } from "./ActiveJobsBar";
import { GALLERY_PAGE_SIZES, GalleryPaginationMode } from "./OutputsGallery";
import RunpodConcurrencyCard from "./settings/RunpodConcurrencyCard";
import StorageCleanupModal from "./settings/StorageCleanupModal";
import { Badge, Button, Label, Select, TextInput, Toggle } from "./ui";

export type SettingsSection = "local" | "storage" | "runpod" | "comfy_cloud" | "llm";

const LLM_SERVICES = [
  { id: "openrouter", label: "OpenRouter", url: "https://openrouter.ai/api/v1" },
  { id: "openai", label: "OpenAI", url: "https://api.openai.com/v1" },
  { id: "groq", label: "Groq", url: "https://api.groq.com/openai/v1" },
  { id: "runpod-qwen3", label: "RunPod · Qwen3 32B", url: "https://api.runpod.ai/v2/qwen3-32b-awq/openai/v1", runpodKey: true },
  { id: "runpod-kimi", label: "RunPod · Moonshot Kimi", url: "https://api.runpod.ai/v2/moonshot-kimi/openai/v1", runpodKey: true },
  { id: "runpod-glm", label: "RunPod · GLM-5.3", url: "https://api.runpod.ai/v2/b1dd8hy2hqo1nb/openai/v1", runpodKey: true },
  { id: "ollama", label: "Ollama (local)", url: "http://127.0.0.1:11434/v1", noKey: true },
  { id: "lmstudio", label: "LM Studio (local)", url: "http://127.0.0.1:1234/v1", noKey: true },
  { id: "custom", label: "Custom (OpenAI-compatible)", url: "" },
];

const KEY_URLS: Record<string, string> = {
  openrouter: "https://openrouter.ai/settings/keys",
  openai: "https://platform.openai.com/api-keys",
  groq: "https://console.groq.com/keys",
};

interface SavedSnapshot {
  endpointId: string;
  comfyCloudBaseUrl: string;
  llmUrl: string;
  llmModel: string;
  enhancerDefaultEngine: EnhancerEngine;
  enhancerSendImages: boolean;
  s3Bucket: string;
  s3Datacenter: string;
  batchConcurrency: number;
}

interface Props {
  client: ForgeHubClient;
  open: boolean;
  initialSection?: SettingsSection | null;
  onClose: () => void;
  onSaved: (endpointId: string, settings?: ForgeHubSettings) => void;
  onDataDirChanged?: (settings: ForgeHubSettings) => void;
  onStorageCleaned?: (settings: ForgeHubSettings) => void;
  galleryMode: GalleryPaginationMode;
  onGalleryModeChange: (mode: GalleryPaginationMode) => void;
  galleryPageSize: number;
  onGalleryPageSizeChange: (size: number) => void;
  batchConfirmThreshold: number;
  onBatchConfirmThresholdChange: (threshold: number) => void;
  favoritesOnlyDefault: boolean;
  onFavoritesOnlyDefaultChange: (value: boolean) => void;
}

function extractApiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const body = raw.replace(/^\d+:\s*/, "");
  try {
    const parsed = JSON.parse(body);
    if (parsed && typeof parsed.detail === "string") return parsed.detail;
  } catch {
    /* plain text */
  }
  return body || raw;
}

function clampConcurrency(n: number): number {
  if (Number.isNaN(n)) return 1;
  return Math.max(1, Math.min(50, Math.floor(n)));
}

export default function SettingsDialog({
  client,
  open,
  initialSection = null,
  onClose,
  onSaved,
  onDataDirChanged,
  onStorageCleaned,
  galleryMode,
  onGalleryModeChange,
  galleryPageSize,
  onGalleryPageSizeChange,
  batchConfirmThreshold,
  onBatchConfirmThresholdChange,
  favoritesOnlyDefault,
  onFavoritesOnlyDefaultChange,
}: Props) {
  const t = useT();
  const { lang, setLang } = useLang();
  const [activeSection, setActiveSection] = useState<SettingsSection>("local");
  const userSwitchedTabRef = useRef(false);
  const bgDetectReqRef = useRef(0);

  const [endpointId, setEndpointId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [keySet, setKeySet] = useState(false);
  const [comfyCloudKey, setComfyCloudKey] = useState("");
  const [comfyCloudKeySet, setComfyCloudKeySet] = useState(false);
  const [comfyCloudBaseUrl, setComfyCloudBaseUrl] = useState("https://cloud.comfy.org");
  const [comfyCloudTesting, setComfyCloudTesting] = useState(false);
  const [comfyCloudMsg, setComfyCloudMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [service, setService] = useState("openrouter");
  const [llmUrl, setLlmUrl] = useState("");
  const [llmModel, setLlmModel] = useState("");
  const [llmKey, setLlmKey] = useState("");
  const [llmKeySet, setLlmKeySet] = useState(false);
  const [enhancerDefaultEngine, setEnhancerDefaultEngine] = useState<EnhancerEngine>("qwenvl");
  const [enhancerSendImages, setEnhancerSendImages] = useState(true);
  const [models, setModels] = useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [endpoints, setEndpoints] = useState<RunpodEndpoint[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [detectMsg, setDetectMsg] = useState("");
  const [s3AccessId, setS3AccessId] = useState("");
  const [s3AccessSecret, setS3AccessSecret] = useState("");
  const [s3IdSet, setS3IdSet] = useState(false);
  const [s3SecretSet, setS3SecretSet] = useState(false);
  const [s3Bucket, setS3Bucket] = useState("");
  const [s3Datacenter, setS3Datacenter] = useState("");
  const [s3Detecting, setS3Detecting] = useState(false);
  const [s3DetectMsg, setS3DetectMsg] = useState("");

  const [batchConcurrency, setBatchConcurrency] = useState(1);
  const [batchConcurrencyInput, setBatchConcurrencyInput] = useState("1");
  const [remoteEndpointKind, setRemoteEndpointKind] = useState<"serverless" | "pod" | "">("");
  const [remoteEndpointName, setRemoteEndpointName] = useState("");
  const [detectedEndpointId, setDetectedEndpointId] = useState("");
  const [remoteWorkersMax, setRemoteWorkersMax] = useState<number | null>(null);
  const [remoteWorkersMin, setRemoteWorkersMin] = useState<number | null>(null);
  const [remoteWorkersInput, setRemoteWorkersInput] = useState("1");
  const [syncLocalOnRemoteApply, setSyncLocalOnRemoteApply] = useState(true);
  const [updatingRemoteWorkers, setUpdatingRemoteWorkers] = useState(false);
  const [workersMsg, setWorkersMsg] = useState("");
  const [workersErr, setWorkersErr] = useState("");

  const [savedSnapshot, setSavedSnapshot] = useState<SavedSnapshot>({
    endpointId: "",
    comfyCloudBaseUrl: "https://cloud.comfy.org",
    llmUrl: "",
    llmModel: "",
    enhancerDefaultEngine: "qwenvl",
    enhancerSendImages: true,
    s3Bucket: "",
    s3Datacenter: "",
    batchConcurrency: 1,
  });

  const [dataDirInfo, setDataDirInfo] = useState<{
    active: string;
    defaultDir: string;
    configured: string;
    cli: string;
    source: DataDirSource;
    fallback: boolean;
    requested: string;
    fallbackReason: string;
  } | null>(null);
  const [dataDirInput, setDataDirInput] = useState("");
  const [copySettings, setCopySettings] = useState(true);
  const [switchingDir, setSwitchingDir] = useState(false);
  const [dirError, setDirError] = useState("");
  const [dirSuccess, setDirSuccess] = useState("");

  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [cleanupSummary, setCleanupSummary] = useState<StorageCleanupSummary | null>(null);
  const [cleanupKeepSettings, setCleanupKeepSettings] = useState(true);
  const [cleanupPreserveFavorites, setCleanupPreserveFavorites] = useState(true);
  const [cleanupConfirmText, setCleanupConfirmText] = useState("");
  const [cleanupRunning, setCleanupRunning] = useState(false);
  const [cleanupError, setCleanupError] = useState("");
  const [cleanupSuccess, setCleanupSuccess] = useState("");

  const bridge = (window as { forgehub?: ForgehubBridge }).forgehub;
  const [upd, setUpd] = useState<UpdateInfo | null>(null);
  const [updChecking, setUpdChecking] = useState(false);

  const selectSection = (sec: SettingsSection) => {
    userSwitchedTabRef.current = true;
    setActiveSection(sec);
  };

  const applyDetectedWorkers = (
    epId: string,
    kind: "serverless" | "pod" | "" | undefined,
    name: string | undefined,
    workers: number | null | undefined,
    workersMin: number | null | undefined
  ) => {
    setDetectedEndpointId(epId.trim().replace(/\/+$/, ""));
    setRemoteEndpointKind(kind || (/^https?:\/\//i.test(epId.trim()) ? "pod" : epId.trim() ? "serverless" : ""));
    setRemoteEndpointName(name || "");
    const maxW = typeof workers === "number" && Number.isFinite(workers) ? workers : null;
    const minW = typeof workersMin === "number" && Number.isFinite(workersMin) ? workersMin : null;
    setRemoteWorkersMax(maxW);
    setRemoteWorkersMin(minW);
    if (maxW !== null && maxW >= 1) {
      setRemoteWorkersInput(String(Math.min(50, maxW)));
    }
    setWorkersMsg("");
    setWorkersErr("");
  };

  const applyEndpointStorage = (ep: RunpodEndpoint) => {
    applyDetectedWorkers(ep.id, ep.kind, ep.name, ep.workers ?? null, ep.workersMin ?? null);
    if (ep.networkVolumeId || ep.datacenter) {
      if (ep.networkVolumeId) setS3Bucket(ep.networkVolumeId);
      if (ep.datacenter) setS3Datacenter(ep.datacenter.toLowerCase());
      setS3DetectMsg(format(t.s3AutoFilled, ep.name || ep.id));
    } else {
      setS3DetectMsg(t.s3NoVolume);
    }
  };

  const detectStorage = async () => {
    const target = endpointId.trim();
    if (!target) return;
    setS3Detecting(true);
    setS3DetectMsg("");
    setWorkersErr("");
    try {
      const res = await client.detectRunpodStorage(target, apiKey || undefined);
      if (!res.found) {
        setS3DetectMsg(t.s3EndpointNotFound);
      } else {
        applyDetectedWorkers(
          res.endpointId || target,
          res.kind,
          res.endpointName,
          res.workers ?? null,
          res.workersMin ?? null
        );
        if (res.networkVolumeId || res.datacenter) {
          if (res.networkVolumeId) setS3Bucket(res.networkVolumeId);
          if (res.datacenter) setS3Datacenter(res.datacenter.toLowerCase());
          setS3DetectMsg(format(t.s3AutoFilled, res.endpointName || res.endpointId));
        } else {
          setS3DetectMsg(t.s3NoVolume);
        }
      }
    } catch (e) {
      setS3DetectMsg(String(e).replace(/^Error:\s*/, "").slice(0, 160));
    } finally {
      setS3Detecting(false);
    }
  };

  const detect = async (key = apiKey) => {
    setDetecting(true);
    setDetectMsg("");
    try {
      const { endpoints: eps, warnings } = await client.getRunpodEndpoints(key || undefined);
      setEndpoints(eps);
      const warnSuffix = warnings?.length ? ` (${warnings.join("; ").slice(0, 120)})` : "";
      if (eps.length === 0) {
        setDetectMsg(`${t.noEndpoints}${warnSuffix}`);
      } else if (eps.length === 1) {
        setEndpointId(eps[0].id);
        applyEndpointStorage(eps[0]);
        const tag = eps[0].kind === "pod" ? "[Pod] " : eps[0].kind === "serverless" ? "[Serverless] " : "";
        setDetectMsg(`Selected ${tag}${eps[0].name || eps[0].id}${warnSuffix}`);
      } else {
        const podsCount = eps.filter((e) => e.kind === "pod").length;
        const svCount = eps.filter((e) => e.kind !== "pod").length;
        setDetectMsg(`${eps.length} detected (${podsCount} Pod, ${svCount} Serverless) — pick one below${warnSuffix}`);
        const currentTarget = endpointId.trim().replace(/\/+$/, "");
        if (currentTarget) {
          const matched = eps.find((ep) => ep.id.replace(/\/+$/, "") === currentTarget);
          if (matched) {
            applyDetectedWorkers(
              matched.id,
              matched.kind,
              matched.name,
              matched.workers ?? null,
              matched.workersMin ?? null
            );
            if (!s3Bucket.trim() && !s3Datacenter.trim()) {
              applyEndpointStorage(matched);
            }
          }
        }
      }
    } catch (e) {
      setEndpoints([]);
      setDetectMsg(String(e).replace(/^Error:\s*/, "").slice(0, 160));
    } finally {
      setDetecting(false);
    }
  };

  const serviceUsesRunpodKey = (id = service) =>
    !!(LLM_SERVICES.find((s) => s.id === id) as { runpodKey?: boolean })?.runpodKey;
  const serviceNeedsKey = (id = service) => {
    const svc = LLM_SERVICES.find((s) => s.id === id);
    return !svc?.noKey && !(svc as { runpodKey?: boolean })?.runpodKey;
  };

  const fetchModels = async (url: string, hasKey = llmKeySet) => {
    if (!url || (serviceNeedsKey() && !hasKey)) {
      setModels([]);
      return;
    }
    setModelsLoading(true);
    try {
      setModels(await client.getProviderModels(url));
    } catch {
      setModels([]);
    } finally {
      setModelsLoading(false);
    }
  };

  const applyLoadedSettings = (s: ForgeHubSettings) => {
    setEndpointId(s.runpod_endpoint_id);
    setKeySet(s.runpod_api_key_set);
    setApiKey("");
    const loadedComfyUrl = (s.comfy_cloud_base_url || "https://cloud.comfy.org").trim();
    setComfyCloudKeySet(Boolean(s.comfy_cloud_api_key_set));
    setComfyCloudKey("");
    setComfyCloudBaseUrl(loadedComfyUrl);
    setComfyCloudMsg(null);
    const svc = LLM_SERVICES.find((x) => x.url === s.chat_llm_url);
    const defSvc = LLM_SERVICES.find((x) => x.id === "runpod-glm")!;
    const resolvedLlmUrl = s.chat_llm_url || defSvc.url;
    setService(svc?.id ?? (s.chat_llm_url ? "custom" : "runpod-glm"));
    setLlmUrl(resolvedLlmUrl);
    setLlmModel(s.chat_llm_model);
    setLlmKeySet(s.chat_llm_key_set);
    setLlmKey("");
    const loadedDefaultEngine: EnhancerEngine =
      s.enhancer_default_engine === "prompt_assist" ? "prompt_assist" : "qwenvl";
    const loadedSendImages = s.enhancer_send_images !== false;
    setEnhancerDefaultEngine(loadedDefaultEngine);
    setEnhancerSendImages(loadedSendImages);
    setS3IdSet(s.runpod_s3_access_id_set);
    setS3SecretSet(s.runpod_s3_access_secret_set);
    setS3Bucket(s.runpod_s3_bucket);
    setS3Datacenter(s.runpod_s3_datacenter);
    const loadedConc = clampConcurrency(Number(s.batch_concurrency ?? 1) || 1);
    setBatchConcurrency(loadedConc);
    setBatchConcurrencyInput(String(loadedConc));
    setS3AccessId("");
    setS3AccessSecret("");
    setEndpoints([]);
    setDetectMsg("");
    setS3DetectMsg("");
    setWorkersMsg("");
    setWorkersErr("");
    setSavedSnapshot({
      endpointId: s.runpod_endpoint_id,
      comfyCloudBaseUrl: loadedComfyUrl,
      llmUrl: resolvedLlmUrl,
      llmModel: s.chat_llm_model,
      enhancerDefaultEngine: loadedDefaultEngine,
      enhancerSendImages: loadedSendImages,
      s3Bucket: s.runpod_s3_bucket,
      s3Datacenter: s.runpod_s3_datacenter,
      batchConcurrency: loadedConc,
    });

    const trimmedEp = (s.runpod_endpoint_id || "").trim();
    if (/^https?:\/\//i.test(trimmedEp)) {
      setDetectedEndpointId(trimmedEp.replace(/\/+$/, ""));
      setRemoteEndpointKind("pod");
      setRemoteEndpointName("");
      setRemoteWorkersMax(null);
      setRemoteWorkersMin(null);
    } else {
      setDetectedEndpointId("");
      setRemoteEndpointKind(trimmedEp ? "serverless" : "");
      setRemoteEndpointName("");
      setRemoteWorkersMax(null);
      setRemoteWorkersMin(null);
      setRemoteWorkersInput("1");
      if (s.runpod_api_key_set && trimmedEp) {
        const reqId = ++bgDetectReqRef.current;
        client
          .detectRunpodStorage(trimmedEp)
          .then((res) => {
            if (reqId !== bgDetectReqRef.current || !res.found) return;
            applyDetectedWorkers(
              res.endpointId || trimmedEp,
              res.kind,
              res.endpointName,
              res.workers ?? null,
              res.workersMin ?? null
            );
          })
          .catch(() => {
            /* ignore background check failures */
          });
      }
    }

    if (s.data_dir !== undefined) {
      const info = {
        active: s.data_dir || "",
        defaultDir: s.default_data_dir || "",
        configured: s.configured_data_dir || "",
        cli: s.cli_data_dir || "",
        source: (s.data_dir_source || "default") as DataDirSource,
        fallback: Boolean(s.data_dir_fallback),
        requested: s.data_dir_requested || "",
        fallbackReason: s.data_dir_fallback_reason || "",
      };
      setDataDirInfo(info);
      setDataDirInput(info.configured || info.active);
    }

    if (s.runpod_api_key_set && !s.runpod_endpoint_id) detect("");
    if (s.chat_llm_url && (s.chat_llm_key_set || !serviceNeedsKey(svc?.id ?? "custom"))) {
      fetchModels(s.chat_llm_url, s.chat_llm_key_set || !serviceNeedsKey(svc?.id ?? "custom"));
    } else if (!s.chat_llm_url && s.runpod_api_key_set) {
      fetchModels(defSvc.url, true);
    } else {
      setModels([]);
    }
  };

  const load = async () => {
    setDirError("");
    setDirSuccess("");
    setCleanupOpen(false);
    setCleanupError("");
    setCleanupSuccess("");
    setError("");
    try {
      const s = await client.getSettings();
      applyLoadedSettings(s);
      if (!initialSection && !userSwitchedTabRef.current && !s.runpod_api_key_set) {
        setActiveSection("runpod");
      }
    } catch {
      /* backend without /settings */
    }
  };

  const openCleanupModal = async () => {
    setCleanupOpen(true);
    setCleanupKeepSettings(true);
    setCleanupConfirmText("");
    setCleanupError("");
    setCleanupSuccess("");
    setCleanupLoading(true);
    setCleanupSummary(null);
    try {
      const sum = await client.getStorageCleanupSummary();
      setCleanupSummary(sum);
      setCleanupPreserveFavorites((sum.favorites?.items ?? 0) > 0);
    } catch (e) {
      setCleanupError(extractApiError(e));
    } finally {
      setCleanupLoading(false);
    }
  };

  const runStorageCleanup = async () => {
    if (cleanupConfirmText.trim() !== "YES") return;
    setCleanupRunning(true);
    setCleanupError("");
    try {
      const res = await client.cleanupStorage({
        confirm: "YES",
        keepSettings: cleanupKeepSettings,
        preserveFavorites: cleanupPreserveFavorites && (cleanupSummary?.favorites?.items ?? 0) > 0,
      });
      applyLoadedSettings(res.settings);
      onStorageCleaned?.(res.settings);
      setCleanupOpen(false);
      setCleanupConfirmText("");
      const fmtSize = res.deleted_bytes <= 0 ? "0 B" : formatBytes(res.deleted_bytes);
      const baseMsg = format(t.storageCleanupDone, res.deleted_files, fmtSize);
      const favMsg =
        res.preserve_favorites && (res.preserved_favorites ?? 0) > 0
          ? format(t.storageCleanupPreservedDone, res.preserved_favorites)
          : "";
      const warnMsg =
        res.skipped_errors.length > 0
          ? ` ${format(t.storageCleanupSkipped, res.skipped_errors.length)}`
          : "";
      setCleanupSuccess(`${baseMsg}${favMsg}${warnMsg}`);
    } catch (e) {
      setCleanupError(extractApiError(e));
    } finally {
      setCleanupRunning(false);
    }
  };

  const applyDataDir = async (targetPath: string) => {
    setSwitchingDir(true);
    setDirError("");
    setDirSuccess("");
    try {
      const s = await client.setDataDir(targetPath, { copySettings });
      applyLoadedSettings(s);
      setDirSuccess(t.dataDirChangedNotice);
      onDataDirChanged?.(s);
    } catch (e) {
      setDirError(extractApiError(e));
    } finally {
      setSwitchingDir(false);
    }
  };

  const applyRemoteWorkers = async () => {
    const target = endpointId.trim();
    const n = parseInt(remoteWorkersInput, 10);
    if (!target || Number.isNaN(n) || n < 1 || n > 50) return;
    const label = remoteEndpointName || target;
    if (!window.confirm(format(t.runpodApplyRemoteConfirm, label, n))) return;

    setUpdatingRemoteWorkers(true);
    setWorkersMsg("");
    setWorkersErr("");
    try {
      const res = await client.updateRunpodWorkers(n, target, apiKey || undefined);
      setRemoteWorkersMax(res.workersMax);
      if (res.workersMin !== undefined) setRemoteWorkersMin(res.workersMin ?? null);
      setRemoteWorkersInput(String(Math.min(50, res.workersMax)));
      if (syncLocalOnRemoteApply) {
        const nextConc = clampConcurrency(res.workersMax);
        setBatchConcurrency(nextConc);
        setBatchConcurrencyInput(String(nextConc));
        try {
          await client.saveSettings({ batch_concurrency: nextConc });
          setSavedSnapshot((prev) => ({ ...prev, batchConcurrency: nextConc }));
        } catch {
          /* user can still persist via Save */
        }
      }
      setWorkersMsg(format(t.runpodApplyRemoteDone, res.workersMax));
    } catch (e) {
      setWorkersErr(extractApiError(e));
    } finally {
      setUpdatingRemoteWorkers(false);
    }
  };

  const onService = (id: string) => {
    setService(id);
    const svc = LLM_SERVICES.find((x) => x.id === id);
    if (svc?.url) {
      setLlmUrl(svc.url);
      fetchModels(svc.url, !serviceNeedsKey(id) || llmKeySet);
    } else {
      setModels([]);
    }
  };

  const handleEndpointIdEdit = (nextVal: string) => {
    const trimmed = nextVal.trim();
    setEndpointId(trimmed);
    const norm = trimmed.replace(/\/+$/, "");
    if (norm !== detectedEndpointId) {
      bgDetectReqRef.current += 1;
      setDetectedEndpointId("");
      setRemoteEndpointName("");
      setRemoteWorkersMax(null);
      setRemoteWorkersMin(null);
      setWorkersMsg("");
      setWorkersErr("");
      setRemoteEndpointKind(/^https?:\/\//i.test(trimmed) ? "pod" : trimmed ? "serverless" : "");
    }
  };

  const handleBatchConcurrencyInputChange = (raw: string) => {
    setBatchConcurrencyInput(raw);
    const n = parseInt(raw, 10);
    if (!Number.isNaN(n) && n >= 1 && n <= 50) {
      setBatchConcurrency(n);
    }
  };

  const handleBatchConcurrencyBlur = () => {
    const n = clampConcurrency(parseInt(batchConcurrencyInput, 10));
    setBatchConcurrency(n);
    setBatchConcurrencyInput(String(n));
  };

  const handleQuickSetBatchConcurrency = (val: number) => {
    const next = clampConcurrency(val);
    setBatchConcurrency(next);
    setBatchConcurrencyInput(String(next));
  };

  const handleRemoteWorkersBlur = () => {
    const n = clampConcurrency(parseInt(remoteWorkersInput, 10));
    setRemoteWorkersInput(String(n));
  };

  useEffect(() => {
    if (!open) return;
    userSwitchedTabRef.current = false;
    setActiveSection(initialSection || "local");
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialSection]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (cleanupOpen) {
        if (!cleanupRunning) setCleanupOpen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, cleanupOpen, cleanupRunning, onClose]);

  if (!open) return null;

  const runpodDirty =
    endpointId !== savedSnapshot.endpointId ||
    s3Bucket !== savedSnapshot.s3Bucket ||
    s3Datacenter !== savedSnapshot.s3Datacenter ||
    batchConcurrency !== savedSnapshot.batchConcurrency ||
    Boolean(apiKey || s3AccessId || s3AccessSecret);

  const comfyCloudDirty =
    comfyCloudBaseUrl.trim() !== savedSnapshot.comfyCloudBaseUrl ||
    Boolean(comfyCloudKey);

  const llmDirty =
    llmUrl !== savedSnapshot.llmUrl ||
    llmModel !== savedSnapshot.llmModel ||
    enhancerDefaultEngine !== savedSnapshot.enhancerDefaultEngine ||
    enhancerSendImages !== savedSnapshot.enhancerSendImages ||
    Boolean(llmKey);

  const hasPendingBackendChanges = runpodDirty || comfyCloudDirty || llmDirty;

  const navGroups: Array<{
    title: string;
    items: Array<{
      id: SettingsSection;
      label: string;
      icon: JSX.Element;
      dotTone?: "warning" | "success" | "accent" | null;
    }>;
  }> = [
    {
      title: t.settingsGroupLocal,
      items: [
        {
          id: "local",
          label: t.settingsTabLocal,
          icon: <SlidersHorizontal size={14} />,
        },
        {
          id: "storage",
          label: t.settingsTabStorage,
          icon: <FolderOpen size={14} />,
          dotTone: dataDirInfo?.fallback ? "warning" : null,
        },
      ],
    },
    {
      title: t.settingsGroupRemote,
      items: [
        {
          id: "runpod",
          label: t.settingsTabRunpod,
          icon: <Zap size={14} />,
          dotTone: runpodDirty
            ? "accent"
            : !keySet
              ? "warning"
              : savedSnapshot.endpointId
                ? "success"
                : null,
        },
        {
          id: "comfy_cloud",
          label: t.settingsTabComfyCloud,
          icon: <Cloud size={14} />,
          dotTone: comfyCloudDirty
            ? "accent"
            : comfyCloudKeySet
              ? "success"
              : null,
        },
        {
          id: "llm",
          label: t.settingsTabLlm,
          icon: <MessageSquare size={14} />,
          dotTone: llmDirty ? "accent" : null,
        },
      ],
    },
  ];

  const dotClass = (tone: "warning" | "success" | "accent" | null | undefined) => {
    if (tone === "warning") return "bg-warning";
    if (tone === "success") return "bg-success";
    if (tone === "accent") return "bg-accent";
    return "";
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    const safeConc = clampConcurrency(batchConcurrency);
    setBatchConcurrency(safeConc);
    setBatchConcurrencyInput(String(safeConc));
    try {
      const s = await client.saveSettings({
        runpod_endpoint_id: endpointId || undefined,
        runpod_api_key: apiKey || undefined,
        comfy_cloud_api_key: comfyCloudKey || undefined,
        comfy_cloud_base_url: comfyCloudBaseUrl.trim() || undefined,
        chat_llm_url: llmUrl,
        chat_llm_model: llmModel,
        chat_llm_key: llmKey || undefined,
        enhancer_default_engine: enhancerDefaultEngine,
        enhancer_send_images: enhancerSendImages,
        runpod_s3_access_id: s3AccessId || undefined,
        runpod_s3_access_secret: s3AccessSecret || undefined,
        runpod_s3_bucket: s3Bucket || undefined,
        runpod_s3_datacenter: s3Datacenter || undefined,
        batch_concurrency: safeConc,
      });
      setKeySet(s.runpod_api_key_set);
      setComfyCloudKeySet(Boolean(s.comfy_cloud_api_key_set));
      setLlmKeySet(s.chat_llm_key_set);
      setS3IdSet(s.runpod_s3_access_id_set);
      setS3SecretSet(s.runpod_s3_access_secret_set);
      setApiKey("");
      setComfyCloudKey("");
      setLlmKey("");
      setS3AccessId("");
      setS3AccessSecret("");
      const savedComfyUrl = (s.comfy_cloud_base_url || "https://cloud.comfy.org").trim();
      setComfyCloudBaseUrl(savedComfyUrl);
      setSavedSnapshot({
        endpointId: s.runpod_endpoint_id,
        comfyCloudBaseUrl: savedComfyUrl,
        llmUrl,
        llmModel,
        enhancerDefaultEngine,
        enhancerSendImages,
        s3Bucket: s.runpod_s3_bucket,
        s3Datacenter: s.runpod_s3_datacenter,
        batchConcurrency: clampConcurrency(Number(s.batch_concurrency ?? safeConc)),
      });
      onSaved(s.runpod_endpoint_id, s);
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="flex h-[min(88vh,690px)] w-[min(94vw,790px)] flex-col overflow-hidden rounded-2xl border border-border-strong bg-panel shadow-[var(--shadow-pop)]"
        style={{ animation: "fh-fade-up .2s ease-out" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-panel/90 px-5 py-3.5">
          <div className="flex items-center gap-2 text-[14px] font-bold tracking-tight">
            <Settings size={15} className="text-accent" /> {t.settings}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-panel-hover hover:text-text"
          >
            <X size={16} />
          </button>
        </div>

        {/* Mobile / Narrow Grouped Tabs */}
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-border bg-bg-elev/50 px-4 py-2 md:hidden">
          {navGroups.map((grp, gi) => (
            <div key={grp.title} className="flex items-center gap-1">
              {gi > 0 && <span className="mx-1 h-4 w-px bg-border" />}
              {grp.items.map((item) => {
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-accent/60 bg-accent/15 text-accent-hover"
                        : "border-transparent text-muted hover:bg-panel-hover hover:text-text"
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {item.dotTone && (
                      <span className={`h-1.5 w-1.5 rounded-full ${dotClass(item.dotTone)}`} />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Split Body */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Desktop Left Grouped Sidebar */}
          <aside className="hidden w-56 shrink-0 flex-col gap-4 overflow-y-auto border-r border-border bg-bg-elev/40 p-3.5 md:flex">
            {navGroups.map((grp, idx) => (
              <div key={grp.title} className={idx > 0 ? "border-t border-border/70 pt-3.5" : ""}>
                <div className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-faint">
                  {grp.title}
                </div>
                <div className="space-y-1">
                  {grp.items.map((item) => {
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectSection(item.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-[12px] font-medium transition-all ${
                          active
                            ? "border-accent/50 bg-accent/15 text-text shadow-[0_0_12px_rgb(124_92_255/0.12)]"
                            : "border-transparent text-muted hover:bg-panel-hover/70 hover:text-text"
                        }`}
                      >
                        <span className={active ? "text-accent" : "text-muted"}>{item.icon}</span>
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.dotTone && (
                          <span className={`h-2 w-2 shrink-0 rounded-full ${dotClass(item.dotTone)}`} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </aside>

          {/* Right Content Area */}
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {activeSection === "local" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg-elev/40 px-4 py-3">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    {t.language}
                  </span>
                  <Select
                    value={lang}
                    onChange={(e) => setLang(e.target.value as Language)}
                    className="w-40 py-1.5 text-[12px]"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-2.5 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                      {t.galleryModeLabel}
                    </span>
                    <Select
                      value={galleryMode}
                      onChange={(e) => onGalleryModeChange(e.target.value as GalleryPaginationMode)}
                      className="w-44 py-1.5 text-[12px]"
                    >
                      <option value="continuous">{t.galleryModeContinuous}</option>
                      <option value="paged">{t.galleryModePaged}</option>
                    </Select>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[12px] text-muted">{t.galleryPageSize}</span>
                    <Select
                      value={String(galleryPageSize)}
                      onChange={(e) => onGalleryPageSizeChange(Number(e.target.value))}
                      className="w-28 py-1.5 font-mono text-[12px]"
                    >
                      {GALLERY_PAGE_SIZES.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    {t.workflowsSection}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12px] text-text">{t.favoritesOnlyDefaultLabel}</div>
                      <div className="text-[10px] text-faint">{t.favoritesOnlyDefaultHint}</div>
                    </div>
                    <Toggle checked={favoritesOnlyDefault} onChange={onFavoritesOnlyDefaultChange} />
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    {t.batchConfirmSection}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12px] text-text">{t.batchConfirmLabel}</div>
                      <div className="text-[10px] text-faint">{t.batchConfirmHint}</div>
                    </div>
                    <TextInput
                      type="number"
                      min={0}
                      max={500}
                      value={String(batchConfirmThreshold)}
                      onChange={(e) => {
                        const raw = parseInt(e.target.value, 10);
                        if (Number.isNaN(raw)) {
                          onBatchConfirmThresholdChange(0);
                        } else {
                          onBatchConfirmThresholdChange(Math.max(0, Math.min(500, raw)));
                        }
                      }}
                      className="w-28 py-1.5 text-right font-mono text-[12px]"
                    />
                  </div>
                </div>

                {bridge?.checkForUpdates && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg-elev/40 px-4 py-3">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                        {t.appUpdatesSection}
                      </div>
                      <div className="text-[12px] font-medium text-text">
                        ForgeHub{upd?.current ? ` v${upd.current}` : ""}
                      </div>
                    </div>
                    <span className="flex items-center gap-2 text-[11px]">
                      {upd?.error && (
                        <span className="text-danger" title={upd.error}>
                          {t.updateFailed}
                          {upd.error !== "failed" ? ` (${upd.error})` : ""}
                        </span>
                      )}
                      {upd?.noReleases && (
                        <span className="text-muted">{format(t.updateNoReleases, upd.current)}</span>
                      )}
                      {upd?.upToDate && !upd?.noReleases && (
                        <span className="text-muted">{format(t.updateUpToDate, upd.current)}</span>
                      )}
                      {upd && !upd.upToDate && !upd.noReleases && !upd.error && (
                        <button
                          type="button"
                          onClick={() => bridge.openExternal?.(upd.downloadUrl ?? upd.releaseUrl ?? "")}
                          className="font-semibold text-accent hover:underline"
                        >
                          v{upd.latest} → {t.updateDownload}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          setUpdChecking(true);
                          setUpd(null);
                          try {
                            setUpd(await bridge.checkForUpdates!());
                          } catch {
                            setUpd({ error: "failed" });
                          } finally {
                            setUpdChecking(false);
                          }
                        }}
                        disabled={updChecking}
                        className="flex items-center gap-1 font-semibold text-accent hover:underline disabled:opacity-50"
                      >
                        <RefreshCw size={10} className={updChecking ? "animate-spin" : ""} />
                        {t.updateCheck}
                      </button>
                    </span>
                  </div>
                )}
              </div>
            )}

            {activeSection === "storage" && (
              <div className="space-y-4">
                {dataDirInfo && (
                  <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                        <FolderOpen size={13} className="text-accent" />
                        {t.dataDirSection}
                      </div>
                      <Badge
                        tone={
                          dataDirInfo.source === "fallback"
                            ? "warning"
                            : dataDirInfo.source === "default"
                              ? "muted"
                              : "accent"
                        }
                      >
                        {dataDirInfo.source === "fallback"
                          ? t.dataDirSourceFallback
                          : dataDirInfo.source === "cli"
                            ? t.dataDirSourceCli
                            : dataDirInfo.source === "env"
                              ? t.dataDirSourceEnv
                              : dataDirInfo.source === "config"
                                ? t.dataDirSourceCustom
                                : t.dataDirSourceDefault}
                      </Badge>
                    </div>

                    <div>
                      <div className="mb-1 text-[10px] uppercase tracking-[0.06em] text-faint">
                        {t.dataDirActive}
                      </div>
                      <div className="select-all break-all rounded-md border border-border bg-bg px-2.5 py-1.5 font-mono text-[11px] text-text">
                        {dataDirInfo.active}
                      </div>
                    </div>

                    {dataDirInfo.fallback && (
                      <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-2 text-[11px] text-warning">
                        <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                        <div className="min-w-0 space-y-0.5">
                          <div className="break-all">
                            {format(t.dataDirFallbackBanner, dataDirInfo.requested, dataDirInfo.active)}
                          </div>
                          {dataDirInfo.fallbackReason && (
                            <div className="text-[10px] opacity-85">
                              {format(t.dataDirFallbackReason, dataDirInfo.fallbackReason)}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {dataDirInfo.source === "cli" && (
                      <div className="rounded-md border border-accent/30 bg-accent/10 px-2.5 py-1.5 text-[10px] text-muted">
                        {t.dataDirCliHint}
                      </div>
                    )}

                    <div>
                      <Label>{t.dataDirInputLabel}</Label>
                      <div className="flex gap-2">
                        <TextInput
                          value={dataDirInput}
                          onChange={(e) => setDataDirInput(e.target.value)}
                          placeholder={t.dataDirPlaceholder}
                          className="font-mono text-[12px]"
                        />
                        {bridge?.selectDirectory && (
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={switchingDir}
                            onClick={async () => {
                              const res = await bridge.selectDirectory!(
                                dataDirInput || dataDirInfo.active
                              );
                              if (!res.canceled && res.path) setDataDirInput(res.path);
                            }}
                            className="shrink-0 px-3 py-1.5 text-[12px]"
                          >
                            {t.dataDirBrowse}
                          </Button>
                        )}
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-start gap-2 text-[11px] text-muted">
                      <input
                        type="checkbox"
                        checked={copySettings}
                        onChange={(e) => setCopySettings(e.target.checked)}
                        className="mt-0.5 accent-[var(--color-accent)]"
                      />
                      <span>
                        <span className="block text-text">{t.dataDirCopySettings}</span>
                        <span className="block text-[10px] text-faint">{t.dataDirCopySettingsHint}</span>
                      </span>
                    </label>

                    {dirError && (
                      <div className="rounded-md bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">
                        {dirError}
                      </div>
                    )}
                    {dirSuccess && (
                      <div className="rounded-md bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
                        {dirSuccess}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-0.5">
                      {(dataDirInfo.source !== "default" || Boolean(dataDirInfo.configured)) && (
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={switchingDir}
                          onClick={() => void applyDataDir("")}
                          className="px-3 py-1.5 text-[11px]"
                        >
                          {t.dataDirResetDefault}
                        </Button>
                      )}
                      <Button
                        type="button"
                        disabled={switchingDir || !dataDirInput.trim()}
                        onClick={() => void applyDataDir(dataDirInput.trim())}
                        className="px-3 py-1.5 text-[11px]"
                      >
                        {switchingDir ? t.dataDirApplying : t.dataDirApply}
                      </Button>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 rounded-xl border border-danger/30 bg-danger/5 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[12px] font-semibold text-text">
                        {t.storageCleanupTitle}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted">
                        {t.storageCleanupPreservedHint}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="danger"
                      disabled={switchingDir}
                      onClick={() => void openCleanupModal()}
                      className="flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-[11px]"
                    >
                      <Trash2 size={12} />
                      {t.storageCleanupButton}
                    </Button>
                  </div>
                  {cleanupSuccess && (
                    <div className="rounded-md bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
                      {cleanupSuccess}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSection === "runpod" && (
              <div className="space-y-4">
                {/* Connection & Endpoint */}
                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                    <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                        <Zap size={11} />
                      </span>
                      {t.runpodServerless}
                    </div>
                    <Badge tone={keySet || apiKey ? "success" : "warning"}>
                      {keySet || apiKey ? t.settingsStatusConfigured : t.settingsStatusKeyMissing}
                    </Badge>
                  </div>

                  <div>
                    <Label>
                      {t.apiKey} {keySet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
                    </Label>
                    <TextInput
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value.trim())}
                      placeholder="rpa_…"
                      className="mb-1 font-mono"
                    />
                    <div className="text-[11px]">
                      <a
                        href="https://console.runpod.io/user/settings"
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent hover:underline"
                      >
                        {t.getApiKey}
                      </a>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <Label>{t.endpointId}</Label>
                      <button
                        type="button"
                        onClick={() => void detect()}
                        disabled={detecting}
                        className="flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline disabled:opacity-50"
                      >
                        <RefreshCw size={10} className={detecting ? "animate-spin" : ""} />
                        {detecting ? t.detecting : t.detect}
                      </button>
                    </div>
                    {endpoints.length > 1 &&
                      (() => {
                        const podEps = endpoints.filter((ep) => ep.kind === "pod");
                        const svEps = endpoints.filter((ep) => ep.kind !== "pod");
                        const renderOption = (ep: RunpodEndpoint) => (
                          <option key={ep.id} value={ep.id}>
                            {ep.kind === "pod" ? "[Pod] " : "[Serverless] "}
                            {ep.name || ep.id}
                            {ep.gpus ? ` · ${ep.gpus}` : ""}
                            {ep.kind === "serverless" && ep.workers != null
                              ? ` · max ${ep.workers}w`
                              : ""}
                            {ep.kind === "pod" && ep.port8000 === false ? " (no :8000)" : ""}
                            {` (${ep.id})`}
                          </option>
                        );
                        return (
                          <Select
                            value={endpointId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setEndpointId(nextId);
                              const picked = endpoints.find((ep) => ep.id === nextId);
                              if (picked) applyEndpointStorage(picked);
                            }}
                            className="mb-2 font-mono"
                          >
                            <option value="">{t.pickEndpoint}</option>
                            {podEps.length > 0 && (
                              <optgroup label={`Pods (${podEps.length})`}>
                                {podEps.map(renderOption)}
                              </optgroup>
                            )}
                            {svEps.length > 0 && (
                              <optgroup label={`Serverless (${svEps.length})`}>
                                {svEps.map(renderOption)}
                              </optgroup>
                            )}
                          </Select>
                        );
                      })()}
                    <TextInput
                      value={endpointId}
                      onChange={(e) => handleEndpointIdEdit(e.target.value)}
                      placeholder="2zehy6ujr6peku or https://<pod-id>-8000.proxy.runpod.net"
                      className="font-mono"
                    />
                    {detectMsg && <div className="mt-1.5 text-[10px] text-muted">{detectMsg}</div>}
                  </div>
                </div>

                {/* Concurrency & RunPod Workers (Level 2) */}
                <RunpodConcurrencyCard
                  endpointId={endpointId}
                  endpointKind={remoteEndpointKind}
                  hasApiKey={Boolean(keySet || apiKey)}
                  remoteWorkersMax={remoteWorkersMax}
                  remoteWorkersMin={remoteWorkersMin}
                  refreshingEndpoint={s3Detecting}
                  onRefreshEndpoint={() => void detectStorage()}
                  batchConcurrency={batchConcurrency}
                  batchConcurrencyInput={batchConcurrencyInput}
                  onBatchConcurrencyInputChange={handleBatchConcurrencyInputChange}
                  onBatchConcurrencyBlur={handleBatchConcurrencyBlur}
                  onQuickSetBatchConcurrency={handleQuickSetBatchConcurrency}
                  remoteWorkersInput={remoteWorkersInput}
                  onRemoteWorkersInputChange={setRemoteWorkersInput}
                  onRemoteWorkersBlur={handleRemoteWorkersBlur}
                  syncLocalOnRemoteApply={syncLocalOnRemoteApply}
                  onSyncLocalOnRemoteApplyChange={setSyncLocalOnRemoteApply}
                  updatingRemoteWorkers={updatingRemoteWorkers}
                  onApplyRemoteWorkers={() => void applyRemoteWorkers()}
                  workersMsg={workersMsg}
                  workersErr={workersErr}
                />

                {/* S3 Storage */}
                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center gap-2 border-b border-border pb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                    <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                      <HardDrive size={11} />
                    </span>
                    {t.s3Section}
                  </div>
                  <div className="text-[11px] text-muted">
                    {t.s3Hint}{" "}
                    <a
                      href="https://console.runpod.io/user/settings"
                      target="_blank"
                      rel="noreferrer"
                      className="text-accent hover:underline"
                    >
                      {t.getApiKey}
                    </a>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label>
                        {t.s3AccessId}{" "}
                        {s3IdSet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
                      </Label>
                      <TextInput
                        type="password"
                        value={s3AccessId}
                        onChange={(e) => setS3AccessId(e.target.value.trim())}
                        placeholder="user_…"
                        className="font-mono"
                      />
                    </div>
                    <div>
                      <Label>
                        {t.s3AccessSecret}{" "}
                        {s3SecretSet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
                      </Label>
                      <TextInput
                        type="password"
                        value={s3AccessSecret}
                        onChange={(e) => setS3AccessSecret(e.target.value.trim())}
                        placeholder="rps_…"
                        className="font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <div className="flex items-center justify-between">
                        <Label>{t.s3Volume}</Label>
                        <button
                          type="button"
                          onClick={() => void detectStorage()}
                          disabled={s3Detecting || !endpointId.trim()}
                          className="flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline disabled:opacity-50"
                        >
                          <RefreshCw size={10} className={s3Detecting ? "animate-spin" : ""} />
                          {s3Detecting ? t.s3Detecting : t.s3Detect}
                        </button>
                      </div>
                      <TextInput
                        value={s3Bucket}
                        onChange={(e) => setS3Bucket(e.target.value.trim())}
                        placeholder="tm2zlohk8s"
                        className="font-mono"
                      />
                    </div>
                    <div>
                      <Label>{t.s3Datacenter}</Label>
                      <TextInput
                        value={s3Datacenter}
                        onChange={(e) => setS3Datacenter(e.target.value.trim().toLowerCase())}
                        placeholder="us-ne-1"
                        className="font-mono"
                      />
                    </div>
                  </div>
                  {s3DetectMsg && <div className="text-[10px] text-muted">{s3DetectMsg}</div>}
                </div>
              </div>
            )}

            {activeSection === "comfy_cloud" && (
              <div className="space-y-4">
                <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                    <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                        <Cloud size={11} />
                      </span>
                      {t.comfyCloudTitle}
                    </div>
                    <Badge tone={comfyCloudKeySet || comfyCloudKey ? "success" : "warning"}>
                      {comfyCloudKeySet || comfyCloudKey ? t.settingsStatusConfigured : t.settingsStatusKeyMissing}
                    </Badge>
                  </div>

                  <div>
                    <Label>
                      {t.apiKey}{" "}
                      {comfyCloudKeySet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
                    </Label>
                    <TextInput
                      type="password"
                      value={comfyCloudKey}
                      onChange={(e) => {
                        setComfyCloudKey(e.target.value.trim());
                        setComfyCloudMsg(null);
                      }}
                      placeholder="comfyui_…"
                      className="mb-1 font-mono"
                    />
                    <div className="text-[11px]">
                      <a
                        href="https://platform.comfy.org/profile/api-keys"
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent hover:underline"
                      >
                        {t.comfyCloudGetKey}
                      </a>
                    </div>
                  </div>

                  <div>
                    <Label>{t.comfyCloudBaseUrl}</Label>
                    <TextInput
                      value={comfyCloudBaseUrl}
                      onChange={(e) => {
                        setComfyCloudBaseUrl(e.target.value);
                        setComfyCloudMsg(null);
                      }}
                      placeholder="https://cloud.comfy.org"
                      className="font-mono"
                    />
                    <div className="mt-1 text-[10.5px] text-faint">{t.comfyCloudBaseUrlHint}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <Button
                      variant="ghost"
                      disabled={comfyCloudTesting || (!comfyCloudKey && !comfyCloudKeySet)}
                      onClick={async () => {
                        setComfyCloudTesting(true);
                        setComfyCloudMsg(null);
                        try {
                          const res = await client.testComfyCloud({
                            api_key: comfyCloudKey || undefined,
                            base_url: comfyCloudBaseUrl.trim() || undefined,
                          });
                          const emailOrId =
                            (res.user?.email as string) ||
                            (res.user?.name as string) ||
                            (res.user?.id as string) ||
                            res.base_url;
                          setComfyCloudMsg({
                            ok: true,
                            text: `${t.comfyCloudConnected}: ${emailOrId}`,
                          });
                        } catch (err) {
                          setComfyCloudMsg({
                            ok: false,
                            text: extractApiError(err),
                          });
                        } finally {
                          setComfyCloudTesting(false);
                        }
                      }}
                    >
                      <RefreshCw size={12} className={comfyCloudTesting ? "animate-spin" : ""} />
                      {comfyCloudTesting ? t.comfyCloudTesting : t.comfyCloudTestConn}
                    </Button>
                    {comfyCloudMsg && (
                      <span
                        className={`text-[11px] ${
                          comfyCloudMsg.ok ? "text-success" : "text-danger"
                        }`}
                      >
                        {comfyCloudMsg.text}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeSection === "llm" && (
              <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
                <div className="flex items-center gap-2 border-b border-border pb-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                  <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
                    <MessageSquare size={11} />
                  </span>
                  {t.promptAssist} (LLM)
                </div>

                <div>
                  <Label>{t.service}</Label>
                  <Select value={service} onChange={(e) => onService(e.target.value)}>
                    {LLM_SERVICES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                </div>

                {service === "custom" && (
                  <div>
                    <Label>{t.openaiCompat}</Label>
                    <TextInput
                      value={llmUrl}
                      onChange={(e) => setLlmUrl(e.target.value.trim())}
                      onBlur={() => void fetchModels(llmUrl)}
                      placeholder="https://your-provider.com/v1"
                      className="font-mono"
                    />
                  </div>
                )}

                <div>
                  <Label>
                    {t.model}
                    {modelsLoading && <RefreshCw size={10} className="ml-1 inline animate-spin" />}
                  </Label>
                  {models.length > 0 ? (
                    <>
                      <Select
                        value={models.includes(llmModel) ? llmModel : llmModel ? "__custom__" : ""}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === "__custom__") {
                            setLlmModel("");
                          } else {
                            setLlmModel(v);
                          }
                        }}
                        className="font-mono"
                      >
                        <option value="">{t.selectModel}</option>
                        {models.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                        <option value="__custom__">{t.customModel}</option>
                      </Select>
                      {(llmModel === "" || !models.includes(llmModel)) && (
                        <TextInput
                          value={llmModel}
                          onChange={(e) => setLlmModel(e.target.value)}
                          placeholder="e.g. my-model:latest"
                          className="mt-2 font-mono"
                        />
                      )}
                    </>
                  ) : (
                    <TextInput
                      value={llmModel}
                      onChange={(e) => setLlmModel(e.target.value)}
                      placeholder="openrouter/free"
                      className="font-mono"
                    />
                  )}
                  {serviceUsesRunpodKey() && (
                    <div className="mt-1.5 text-[10px] text-muted">{t.runpodKeyHint}</div>
                  )}
                  {!llmKeySet && serviceNeedsKey() && (
                    <div className="mt-1.5 text-[10px] text-muted">{t.saveKeyHint}</div>
                  )}
                </div>

                <div>
                  <Label>
                    {t.apiKey}{" "}
                    {llmKeySet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
                  </Label>
                  <TextInput
                    type="password"
                    value={llmKey}
                    onChange={(e) => setLlmKey(e.target.value.trim())}
                    placeholder="sk-or-…"
                    className="mb-1 font-mono"
                  />
                  {KEY_URLS[service] && (
                    <div className="text-[11px]">
                      <a
                        href={KEY_URLS[service]}
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent hover:underline"
                      >
                        {t.getApiKey}
                      </a>
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-border pt-3">
                  <div>
                    <Label>{t.enhancerDefaultEngine}</Label>
                    <Select
                      value={enhancerDefaultEngine}
                      onChange={(e) =>
                        setEnhancerDefaultEngine(
                          e.target.value === "prompt_assist" ? "prompt_assist" : "qwenvl"
                        )
                      }
                    >
                      <option value="qwenvl">{t.enhancerModeQwenvl}</option>
                      <option value="prompt_assist">{t.enhancerModeLlm}</option>
                    </Select>
                    <div className="mt-1 text-[10px] text-muted">{t.enhancerDefaultEngineHint}</div>
                  </div>

                  <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-bg-elev/40 px-3 py-2.5">
                    <div>
                      <div className="text-[12px] font-medium text-text">{t.enhancerSendImages}</div>
                      <div className="mt-0.5 text-[10px] text-muted">{t.enhancerSendImagesHint}</div>
                    </div>
                    <Toggle checked={enhancerSendImages} onChange={setEnhancerSendImages} />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Fixed Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-panel/90 px-5 py-3">
          <div className="min-w-0 flex-1 text-[11px]">
            {error ? (
              <span className="text-danger">{error}</span>
            ) : hasPendingBackendChanges ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-warning">
                <span className="h-2 w-2 rounded-full bg-warning" />
                {t.settingsUnsavedChanges}
              </span>
            ) : (
              <span className="text-faint">{t.settingsLocalAutoSaved}</span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {hasPendingBackendChanges ? t.cancel : t.close}
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSave()}>
              {saving ? t.saving : t.save}
            </Button>
          </div>
        </div>
      </div>

      <StorageCleanupModal
        open={cleanupOpen}
        loading={cleanupLoading}
        running={cleanupRunning}
        summary={cleanupSummary}
        keepSettings={cleanupKeepSettings}
        onKeepSettingsChange={setCleanupKeepSettings}
        preserveFavorites={cleanupPreserveFavorites}
        onPreserveFavoritesChange={setCleanupPreserveFavorites}
        confirmText={cleanupConfirmText}
        onConfirmTextChange={setCleanupConfirmText}
        error={cleanupError}
        onClose={() => setCleanupOpen(false)}
        onConfirm={() => void runStorageCleanup()}
      />
    </div>
  );
}
