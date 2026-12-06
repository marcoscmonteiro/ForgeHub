import { AlertTriangle, FolderOpen, HardDrive, MessageSquare, RefreshCw, Settings, Trash2, X, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import type { DataDirSource, ForgeHubClient, ForgeHubSettings, ForgehubBridge, RunpodEndpoint, StorageCleanupSummary, UpdateInfo } from "../api";
import { formatBytes } from "./ActiveJobsBar";
import { GALLERY_PAGE_SIZES, GalleryPaginationMode } from "./OutputsGallery";
import { Badge, Button, Label, Select, TextInput } from "./ui";
import { LANGUAGES, Language, format, useLang, useT } from "../i18n";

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

interface Props {
  client: ForgeHubClient;
  open: boolean;
  onClose: () => void;
  onSaved: (endpointId: string) => void;
  onDataDirChanged?: (settings: ForgeHubSettings) => void;
  onStorageCleaned?: (settings: ForgeHubSettings) => void;
  galleryMode: GalleryPaginationMode;
  onGalleryModeChange: (mode: GalleryPaginationMode) => void;
  galleryPageSize: number;
  onGalleryPageSizeChange: (size: number) => void;
  batchConfirmThreshold: number;
  onBatchConfirmThresholdChange: (threshold: number) => void;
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

export default function SettingsDialog({
  client,
  open,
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
}: Props) {
  const t = useT();
  const { lang, setLang } = useLang();
  const [endpointId, setEndpointId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [keySet, setKeySet] = useState(false);
  const [service, setService] = useState("openrouter");
  const [llmUrl, setLlmUrl] = useState("");
  const [llmModel, setLlmModel] = useState("");
  const [llmKey, setLlmKey] = useState("");
  const [llmKeySet, setLlmKeySet] = useState(false);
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
  const [cleanupConfirmText, setCleanupConfirmText] = useState("");
  const [cleanupRunning, setCleanupRunning] = useState(false);
  const [cleanupError, setCleanupError] = useState("");
  const [cleanupSuccess, setCleanupSuccess] = useState("");
  const bridge = (window as { forgehub?: ForgehubBridge }).forgehub;
  const [upd, setUpd] = useState<UpdateInfo | null>(null);
  const [updChecking, setUpdChecking] = useState(false);

  const applyEndpointStorage = (ep: RunpodEndpoint) => {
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
    try {
      const res = await client.detectRunpodStorage(target, apiKey || undefined);
      if (!res.found) {
        setS3DetectMsg(t.s3EndpointNotFound);
      } else if (res.networkVolumeId || res.datacenter) {
        if (res.networkVolumeId) setS3Bucket(res.networkVolumeId);
        if (res.datacenter) setS3Datacenter(res.datacenter.toLowerCase());
        setS3DetectMsg(format(t.s3AutoFilled, res.endpointName || res.endpointId));
      } else {
        setS3DetectMsg(t.s3NoVolume);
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
        if (currentTarget && !s3Bucket.trim() && !s3Datacenter.trim()) {
          const matched = eps.find((ep) => ep.id.replace(/\/+$/, "") === currentTarget);
          if (matched) applyEndpointStorage(matched);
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
    if (!url || (serviceNeedsKey() && !hasKey)) { setModels([]); return; }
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
    const svc = LLM_SERVICES.find((x) => x.url === s.chat_llm_url);
    const defSvc = LLM_SERVICES.find((x) => x.id === "runpod-glm")!;
    setService(svc?.id ?? (s.chat_llm_url ? "custom" : "runpod-glm"));
    setLlmUrl(s.chat_llm_url || defSvc.url);
    setLlmModel(s.chat_llm_model);
    setLlmKeySet(s.chat_llm_key_set);
    setLlmKey("");
    setS3IdSet(s.runpod_s3_access_id_set);
    setS3SecretSet(s.runpod_s3_access_secret_set);
    setS3Bucket(s.runpod_s3_bucket);
    setS3Datacenter(s.runpod_s3_datacenter);
    setBatchConcurrency(Math.max(1, Math.min(10, Number(s.batch_concurrency ?? 1) || 1)));
    setS3AccessId("");
    setS3AccessSecret("");
    setEndpoints([]);
    setDetectMsg("");
    setS3DetectMsg("");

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
      });
      applyLoadedSettings(res.settings);
      onStorageCleaned?.(res.settings);
      setCleanupOpen(false);
      setCleanupConfirmText("");
      const fmtSize = res.deleted_bytes <= 0 ? "0 B" : formatBytes(res.deleted_bytes);
      const baseMsg = format(t.storageCleanupDone, res.deleted_files, fmtSize);
      const warnMsg = res.skipped_errors.length > 0
        ? ` ${format(t.storageCleanupSkipped, res.skipped_errors.length)}`
        : "";
      setCleanupSuccess(`${baseMsg}${warnMsg}`);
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

  useEffect(() => {
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        className="max-h-[90vh] w-[440px] overflow-y-auto rounded-2xl border border-border-strong bg-panel p-6 shadow-[var(--shadow-pop)]"
        style={{ animation: "fh-fade-up .2s ease-out" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[14px] font-bold tracking-tight">
            <Settings size={15} className="text-accent" /> {t.settings}
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 text-muted transition-colors hover:bg-panel-hover hover:text-text"><X size={16} /></button>
        </div>

        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-border bg-panel px-3 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{t.language}</span>
          <Select
            value={lang}
            onChange={(e) => setLang(e.target.value as Language)}
            className="w-36 py-1 text-[12px]"
          >
            {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </Select>
        </div>

        <div className="mb-5 space-y-2 rounded-lg border border-border bg-panel px-3 py-2.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              {t.galleryModeLabel}
            </span>
            <Select
              value={galleryMode}
              onChange={(e) => onGalleryModeChange(e.target.value as GalleryPaginationMode)}
              className="w-44 py-1 text-[12px]"
            >
              <option value="continuous">{t.galleryModeContinuous}</option>
              <option value="paged">{t.galleryModePaged}</option>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-muted">{t.galleryPageSize}</span>
            <Select
              value={String(galleryPageSize)}
              onChange={(e) => onGalleryPageSizeChange(Number(e.target.value))}
              className="w-28 py-1 font-mono text-[12px]"
            >
              {GALLERY_PAGE_SIZES.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </div>
        </div>

        <div className="mb-5 space-y-2 rounded-lg border border-border bg-panel px-3 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            {t.batchSettingsLabel}
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-muted">{t.batchConcurrencyLabel}</span>
            <Select
              value={String(batchConcurrency)}
              onChange={(e) => setBatchConcurrency(Number(e.target.value))}
              className="w-28 py-1 font-mono text-[12px]"
            >
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] text-muted">{t.batchConfirmLabel}</div>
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
              className="w-28 py-1 text-right font-mono text-[12px]"
            />
          </div>
        </div>

        {bridge?.checkForUpdates && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-border bg-panel px-3 py-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              ForgeHub{upd?.current ? ` v${upd.current}` : ""}
            </span>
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
                  onClick={() => bridge.openExternal?.(upd.downloadUrl ?? upd.releaseUrl ?? "")}
                  className="font-semibold text-accent hover:underline"
                >
                  v{upd.latest} → {t.updateDownload}
                </button>
              )}
              <button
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

        {dataDirInfo && (
          <div className="mb-5 space-y-2.5 rounded-lg border border-border bg-panel px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                <FolderOpen size={12} className="text-accent" />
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
              <div className="mb-1 text-[10px] uppercase tracking-[0.06em] text-faint">{t.dataDirActive}</div>
              <div className="select-all break-all rounded-md border border-border bg-bg-elev px-2.5 py-1.5 font-mono text-[11px] text-text">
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
                      const res = await bridge.selectDirectory!(dataDirInput || dataDirInfo.active);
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

            <div className="border-t border-border/70 pt-2.5">
              {cleanupSuccess && (
                <div className="mb-2 rounded-md bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
                  {cleanupSuccess}
                </div>
              )}
              <div className="flex items-center justify-end">
                <Button
                  type="button"
                  variant="danger"
                  disabled={switchingDir}
                  onClick={() => void openCleanupModal()}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-[11px]"
                >
                  <Trash2 size={12} />
                  {t.storageCleanupButton}
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="mb-3 flex items-center gap-2 border-b border-border pb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
          <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
            <Zap size={11} />
          </span>
          {t.runpodServerless}
        </div>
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
        <div className="mb-3 text-[11px]">
          <a href="https://console.runpod.io/user/settings" target="_blank" rel="noreferrer" className="text-accent hover:underline">
            {t.getApiKey}
          </a>
        </div>
        <div className="flex items-center justify-between">
          <Label>{t.endpointId}</Label>
          <button
            onClick={() => detect()}
            disabled={detecting}
            className="flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline disabled:opacity-50"
          >
            <RefreshCw size={10} className={detecting ? "animate-spin" : ""} />
            {detecting ? t.detecting : t.detect}
          </button>
        </div>
        {endpoints.length > 1 && (() => {
          const podEps = endpoints.filter((ep) => ep.kind === "pod");
          const svEps = endpoints.filter((ep) => ep.kind !== "pod");
          const renderOption = (ep: RunpodEndpoint) => (
            <option key={ep.id} value={ep.id}>
              {ep.kind === "pod" ? "[Pod] " : "[Serverless] "}
              {ep.name || ep.id}
              {ep.gpus ? ` · ${ep.gpus}` : ""}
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
          onChange={(e) => setEndpointId(e.target.value.trim())}
          placeholder="2zehy6ujr6peku or https://<pod-id>-8000.proxy.runpod.net"
          className="mb-1 font-mono"
        />
        {detectMsg && <div className="mb-2 text-[10px] text-muted">{detectMsg}</div>}
        <div className="mb-4" />

        <div className="mb-3 mt-5 flex items-center gap-2 border-b border-border pb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
          <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
            <HardDrive size={11} />
          </span>
          {t.s3Section}
        </div>
        <div className="mb-3 text-[11px] text-muted">
          {t.s3Hint}{" "}
          <a href="https://console.runpod.io/user/settings" target="_blank" rel="noreferrer" className="text-accent hover:underline">
            {t.getApiKey}
          </a>
        </div>
        <Label>
          {t.s3AccessId} {s3IdSet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
        </Label>
        <TextInput
          type="password"
          value={s3AccessId}
          onChange={(e) => setS3AccessId(e.target.value.trim())}
          placeholder="user_…"
          className="mb-3 font-mono"
        />
        <Label>
          {t.s3AccessSecret} {s3SecretSet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
        </Label>
        <TextInput
          type="password"
          value={s3AccessSecret}
          onChange={(e) => setS3AccessSecret(e.target.value.trim())}
          placeholder="rps_…"
          className="mb-3 font-mono"
        />
        <div className="flex items-center justify-between">
          <Label>{t.s3Volume}</Label>
          <button
            type="button"
            onClick={detectStorage}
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
          className="mb-3 font-mono"
        />
        <Label>{t.s3Datacenter}</Label>
        <TextInput
          value={s3Datacenter}
          onChange={(e) => setS3Datacenter(e.target.value.trim().toLowerCase())}
          placeholder="us-ne-1"
          className="mb-4 font-mono"
        />
        {s3DetectMsg && <div className="-mt-2 mb-3 text-[10px] text-muted">{s3DetectMsg}</div>}

        <div className="mb-3 mt-5 flex items-center gap-2 border-b border-border pb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
          <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
            <MessageSquare size={11} />
          </span>
          {t.promptAssist} (LLM)
        </div>
        <Label>{t.service}</Label>
        <div className="mb-3">
          <Select value={service} onChange={(e) => onService(e.target.value)}>
            {LLM_SERVICES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
        </div>
        {service === "custom" && (
          <>
            <Label>{t.openaiCompat}</Label>
            <TextInput
              value={llmUrl}
              onChange={(e) => setLlmUrl(e.target.value.trim())}
              onBlur={() => fetchModels(llmUrl)}
              placeholder="https://your-provider.com/v1"
              className="mb-3 font-mono"
            />
          </>
        )}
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
              className="mb-1 font-mono"
            >
              <option value="">{t.selectModel}</option>
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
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
            className="mb-1 font-mono"
          />
        )}
        {serviceUsesRunpodKey() && (
          <div className="mb-2 text-[10px] text-muted">{t.runpodKeyHint}</div>
        )}
        {!llmKeySet && serviceNeedsKey() && (
          <div className="mb-2 text-[10px] text-muted">{t.saveKeyHint}</div>
        )}
        <div className="mb-3" />
        <Label>
          {t.apiKey} {llmKeySet && <span className="normal-case text-accent">{t.apiKeySet}</span>}
        </Label>
        <TextInput
          type="password"
          value={llmKey}
          onChange={(e) => setLlmKey(e.target.value.trim())}
          placeholder="sk-or-…"
          className="mb-1 font-mono"
        />
        {KEY_URLS[service] && (
          <div className="mb-3 text-[11px]">
            <a href={KEY_URLS[service]} target="_blank" rel="noreferrer" className="text-accent hover:underline">
              {t.getApiKey}
            </a>
          </div>
        )}

        {error && <div className="mb-3 rounded-lg bg-danger/10 px-3 py-2 text-[12px] text-danger">{error}</div>}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t.cancel}</Button>
          <Button
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              setError("");
              try {
                const s = await client.saveSettings({
                  runpod_endpoint_id: endpointId || undefined,
                  runpod_api_key: apiKey || undefined,
                  chat_llm_url: llmUrl,
                  chat_llm_model: llmModel,
                  chat_llm_key: llmKey || undefined,
                  runpod_s3_access_id: s3AccessId || undefined,
                  runpod_s3_access_secret: s3AccessSecret || undefined,
                  runpod_s3_bucket: s3Bucket || undefined,
                  runpod_s3_datacenter: s3Datacenter || undefined,
                  batch_concurrency: batchConcurrency,
                });
                setKeySet(s.runpod_api_key_set);
                setLlmKeySet(s.chat_llm_key_set);
                setS3IdSet(s.runpod_s3_access_id_set);
                setS3SecretSet(s.runpod_s3_access_secret_set);
                setApiKey("");
                setLlmKey("");
                setS3AccessId("");
                setS3AccessSecret("");
                onSaved(s.runpod_endpoint_id);
                onClose();
              } catch (e) {
                setError(String(e));
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? t.saving : t.save}
          </Button>
        </div>
      </div>

      {cleanupOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={(e) => {
            e.stopPropagation();
            if (!cleanupRunning) setCleanupOpen(false);
          }}
        >
          <div
            className="max-h-[90vh] w-[460px] overflow-y-auto rounded-2xl border border-danger/40 bg-panel p-5 shadow-[var(--shadow-pop)]"
            style={{ animation: "fh-fade-up .15s ease-out" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[14px] font-bold text-danger">
                <Trash2 size={15} />
                {t.storageCleanupTitle}
              </div>
              <button
                type="button"
                disabled={cleanupRunning}
                onClick={() => setCleanupOpen(false)}
                className="rounded-md p-1 text-muted hover:bg-panel-hover hover:text-text disabled:opacity-40"
              >
                <X size={15} />
              </button>
            </div>

            <div className="mb-3 flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2.5 text-[12px] leading-relaxed text-danger">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>{t.storageCleanupWarning}</span>
            </div>

            {cleanupLoading && (
              <div className="py-6 text-center text-[12px] text-muted">
                {t.storageCleanupLoading}
              </div>
            )}

            {cleanupSummary && (
              <div className="space-y-3">
                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-faint">
                    {t.storageCleanupBaseDir}
                  </div>
                  <div className="select-all break-all rounded-md border border-border bg-bg-elev px-2.5 py-1.5 font-mono text-[11px] text-text">
                    {cleanupSummary.data_dir}
                  </div>
                </div>

                {(() => {
                  const fmtSize = (b: number) => (b <= 0 ? "0 B" : formatBytes(b));
                  const cats = cleanupSummary.categories;
                  const totals = cleanupKeepSettings
                    ? cleanupSummary.totals_keep_settings
                    : cleanupSummary.totals_reset_all;
                  const rows = [
                    { label: t.storageCleanupOutputs, files: cats.outputs.files, bytes: cats.outputs.bytes },
                    { label: t.storageCleanupUploads, files: cats.uploads.files, bytes: cats.uploads.bytes },
                    { label: t.storageCleanupThumbs, files: cats.thumbs.files, bytes: cats.thumbs.bytes },
                    {
                      label: `${t.storageCleanupDatabase} (${format(t.storageCleanupDatabaseDetail, cats.database.jobs, cats.database.batches)})`,
                      files: cats.database.files,
                      bytes: cats.database.bytes,
                    },
                  ];
                  if (!cleanupKeepSettings && cats.settings.exists) {
                    rows.push({
                      label: t.storageCleanupSettings,
                      files: cats.settings.files,
                      bytes: cats.settings.bytes,
                    });
                  }
                  return (
                    <div className="rounded-lg border border-border bg-bg-elev/70 p-3 text-[11px]">
                      <div className="space-y-1.5">
                        {rows.map((r) => (
                          <div key={r.label} className="flex items-center justify-between gap-2 text-muted">
                            <span className="min-w-0 truncate">{r.label}</span>
                            <span className="shrink-0 font-mono tabular-nums text-text">
                              {format(t.storageCleanupFilesCount, r.files)} · {fmtSize(r.bytes)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2 font-semibold text-text">
                        <span>{t.storageCleanupTotal}</span>
                        <span className="font-mono tabular-nums text-danger">
                          {format(t.storageCleanupFilesCount, totals.files)} · {fmtSize(totals.bytes)}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div className="text-[10px] text-faint">
                  {t.storageCleanupPreservedHint}
                </div>

                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-bg-elev/40 px-2.5 py-2 text-[11px]">
                  <input
                    type="checkbox"
                    checked={cleanupKeepSettings}
                    onChange={(e) => setCleanupKeepSettings(e.target.checked)}
                    disabled={cleanupRunning}
                    className="mt-0.5 accent-[var(--color-accent)]"
                  />
                  <span>
                    <span className="block font-medium text-text">{t.storageCleanupKeepSettings}</span>
                    <span className="block text-[10px] text-faint">{t.storageCleanupKeepSettingsHint}</span>
                  </span>
                </label>

                {cleanupSummary.has_active_work && (
                  <div className="rounded-md border border-danger/40 bg-danger/10 px-2.5 py-2 text-[11px] text-danger">
                    {t.storageCleanupActiveBlocked}
                  </div>
                )}

                <div>
                  <Label>{t.storageCleanupConfirmLabel}</Label>
                  <TextInput
                    value={cleanupConfirmText}
                    onChange={(e) => setCleanupConfirmText(e.target.value)}
                    placeholder={t.storageCleanupConfirmPlaceholder}
                    disabled={cleanupRunning || cleanupSummary.has_active_work}
                    className="font-mono text-[13px]"
                    autoFocus
                  />
                </div>
              </div>
            )}

            {cleanupError && (
              <div className="mt-3 rounded-md bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">
                {cleanupError}
              </div>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={cleanupRunning}
                onClick={() => setCleanupOpen(false)}
              >
                {t.cancel}
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={
                  cleanupRunning ||
                  cleanupLoading ||
                  !cleanupSummary ||
                  cleanupSummary.has_active_work ||
                  cleanupConfirmText.trim() !== "YES"
                }
                onClick={() => void runStorageCleanup()}
              >
                {cleanupRunning ? t.storageCleanupRunning : t.storageCleanupConfirmButton}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
