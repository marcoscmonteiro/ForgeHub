export type ParamRole =
  | "none"
  | "primary_prompt"
  | "prompt_modifier"
  | "random_seed"
  | "enhancer_toggle"
  | "bypass_toggle"
  | "media_image"
  | "media_video"
  | "media_audio"
  | "resolution_split";

export interface WorkflowParam {
  key: string; // unique form-state id (v2: carries no behaviour)
  role?: ParamRole; // v2 semantic role; absent on legacy v1 metas
  label?: string;
  type?: string; // text | int | float | select | images | video
  target?: string; // "job" | "node:<id>:<widget>"
  widget?: string; // aspect_ratio | searchable_select | chips | toggle | textarea | wildcard_textarea | input | select
  section?: string; // Prompt | Generation | Post-processing | Parameters
  options?: string[];
  max?: number;
  default?: unknown;
  wildcard_prefix?: string;
  prepend?: boolean;
  splits?: string[];
  cast?: "int" | "float" | string;
  parent?: string;
}

export interface Workflow {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  parameters: WorkflowParam[];
  outputs: string[];
  handler?: string;
  public_endpoint?: boolean;
  price_hint?: string;
  order?: number | null;
  endpoint_id?: string;
  endpoint_name?: string;
  bypass_groups?: Record<string, string[]>;
  provider?: "runpod" | "comfy_cloud";
  comfy_cloud_url?: string;
  remote_source_path?: string;
  base_workflow_id?: string;
  is_custom?: boolean;
  schema_version?: number; // 2 = explicit roles (custom/Studio workflows are always 2)
}

export interface ComfyCloudRemoteWorkflow {
  path: string;
  name: string;
  size?: number;
  modified?: number;
  imported: boolean;
  local_workflow_id?: string | null;
}

export interface InspectedWidget {
  node_id: string;
  widget: string;
  key: string;
  target: string;
  label: string;
  type: string;
  display_widget?: string;
  section?: string;
  default: unknown;
  options?: string[];
  max?: number;
  recommended: boolean;
  is_media: boolean;
}

export interface InspectedNode {
  node_id: string;
  class_type: string;
  title: string;
  widgets: InspectedWidget[];
}

export interface InspectWorkflowResult {
  format: string;
  was_converted: boolean;
  warnings: string[];
  api_graph: Record<string, unknown>;
  nodes: InspectedNode[];
  draft_meta: Workflow;
  existing_meta?: Workflow;
}

export interface SyncWorkflowResult {
  merged_meta: Workflow;
  api_graph: Record<string, unknown>;
  nodes: InspectedNode[];
  orphaned_parameters: WorkflowParam[];
  new_recommended_parameters: WorkflowParam[];
  warnings: string[];
  saved: boolean;
}

export interface WorkflowValidationIssue {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  param_index?: number | null;
  param_key?: string | null;
  fixable?: boolean;
  fix?: Record<string, unknown> | null;
}

export interface WorkflowValidationResult {
  valid: boolean;
  has_errors: boolean;
  has_warnings: boolean;
  summary: {
    errors: number;
    warnings: number;
    infos: number;
  };
  issues: WorkflowValidationIssue[];
}

export interface UpdateInfo {
  upToDate?: boolean;
  noReleases?: boolean;
  error?: string;
  current?: string;
  latest?: string;
  releaseUrl?: string;
  downloadUrl?: string;
  notes?: string;
}

export interface ForgehubBridge {
  backendUrl?: string;
  platform?: string;
  checkForUpdates?: () => Promise<UpdateInfo>;
  openExternal?: (url: string) => void;
  selectDirectory?: (defaultPath?: string) => Promise<{ canceled: boolean; path?: string }>;
  revealFile?: (filePath: string) => Promise<boolean>;
  openPath?: (dirPath: string) => Promise<boolean>;
}

export interface ChatChoice {
  label: string;
  send: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  choices?: ChatChoice[];
  error?: boolean;
}

export interface ChatOptions {
  backend?: string;
  model?: string;
  max_tokens?: number;
  temperature?: number;
  thinking?: boolean;
}

export type EnhancerEngine = "qwenvl" | "prompt_assist";

export interface EnhancePromptParams {
  workflow_id: string;
  prompt: string;
  vl_preset?: string;
  seconds?: string | number | null;
  camera_tag?: string;
  style_tag?: string;
  style?: string;
  images?: string[];
  use_vision?: boolean;
  model?: string;
}

export interface EnhancePromptResult {
  prompt: string;
  enhanced_prompt: string;
  used_vision: boolean;
  warning?: string | null;
}

export interface ChatResult {
  thinking: string;
  message: string;
  actions: Array<Record<string, unknown>>;
  choices?: ChatChoice[];
}

export interface ExecuteResult {
  prompt_id: string;
  status: string;
  batch_id?: string | null;
  total_count?: number;
}

export interface OutputFile {
  filename: string;
  subfolder: string;
  type: string;
  url: string;
  remote_url?: string; // original PE URL — reusable as chained input (~7d expiry)
  thumb?: string;
  size?: number;
  mtime?: number;
  is_favorite?: boolean;
  favorited_at?: number | null;
  media_type?: string | null;
  job_id?: string | null;
  workflow_id?: string | null;
  workflow_name?: string | null;
  prompt_snippet?: string | null;
  meta_source?: string | null;
  tags?: string[];
  notes?: string;
  collection_ids?: string[];
  duration_s?: number | null;
  width?: number | null;
  height?: number | null;
  has_audio?: boolean | null;
  has_editor_project?: boolean;
}

export type LibrarySort =
  | "mtime_desc"
  | "mtime_asc"
  | "size_desc"
  | "duration_desc"
  | "duration_asc"
  | "name_asc"
  | "favorited_desc";
export type BatchNotesMode = "append" | "replace" | "clear";

export interface LibraryItem extends OutputFile {
  media_type: "image" | "video" | "audio" | "file" | string;
  is_favorite: boolean;
  workflow_id: string;
  workflow_name: string;
  prompt_snippet: string;
  meta_source: string;
  tags: string[];
  notes: string;
  collection_ids: string[];
}

export interface LibraryListResponse {
  items: LibraryItem[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

export interface LibraryWorkflowFacet {
  workflow_id: string;
  workflow_name: string;
  count: number;
}

export interface LibrarySubfolderFacet {
  subfolder: string;
  count: number;
}

export interface LibraryTagFacet {
  tag: string;
  count: number;
}

export interface LibraryCollectionFacet {
  collection_id: string;
  name: string;
  description: string;
  count: number;
}

export interface LibraryFacetsResponse {
  total: number;
  total_bytes: number;
  favorites: number;
  by_kind: Record<string, number>;
  workflows: LibraryWorkflowFacet[];
  subfolders: LibrarySubfolderFacet[];
  tags: LibraryTagFacet[];
  collections: LibraryCollectionFacet[];
  unlinked_count: number;
}

export interface RevealOutputResponse {
  path: string;
  revealed: boolean;
}

export interface LibraryExportRequest {
  destination_dir: string;
  scope: "items" | "favorites" | "collection";
  items?: Array<{ filename: string; subfolder: string }>;
  collection_id?: string;
  include_meta?: boolean;
  conflict?: "skip" | "rename";
}

export interface LibraryExportResponse {
  destination_dir: string;
  copied: number;
  skipped: number;
  errors: string[];
  total_bytes: number;
}

export interface LibraryTimelineDay {
  day: string;
  count: number;
}

export interface LibraryTimelineMonth {
  month: string;
  count: number;
  days: LibraryTimelineDay[];
}

export interface LibraryTimelineYear {
  year: number;
  count: number;
  months: LibraryTimelineMonth[];
}

export interface LibraryTimelineResponse {
  total: number;
  years: LibraryTimelineYear[];
}

export interface ReindexResponse {
  scanned: number;
  indexed: number;
  updated: number;
  removed: number;
  total: number;
}

export interface OutputListResponse {
  outputs: OutputFile[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

export interface OutputMetaEntry {
  filename: string;
  subfolder: string;
  workflow: string;
  prompt: string;
  prompt_expanded?: string;
  parameters: Record<string, unknown>;
  texts: Record<string, string>;
  created: string;
}

export interface OutputJobLookup {
  source: "job_store" | "embedded_meta" | "none";
  job: JobRecord | null;
  has_editor_project?: boolean;
  project_filename?: string | null;
}

export interface RunpodEndpoint {
  id: string;
  name: string;
  gpus: string;
  workers?: number;
  workersMin?: number | null;
  kind?: "serverless" | "pod";
  status?: string;
  port8000?: boolean;
  networkVolumeId?: string;
  networkVolumeName?: string;
  datacenter?: string;
}

export interface RunpodEndpointsResponse {
  endpoints: RunpodEndpoint[];
  warnings?: string[];
}

export interface RunpodStorageDetection {
  found: boolean;
  endpointId: string;
  endpointName?: string;
  kind?: "serverless" | "pod" | "";
  networkVolumeId: string;
  networkVolumeName?: string;
  datacenter: string;
  workers?: number | null;
  workersMin?: number | null;
  warnings?: string[];
}

export interface RunpodWorkersUpdateResponse {
  endpointId: string;
  workersMax: number;
  workersMin?: number | null;
}

export type DataDirSource = "default" | "config" | "cli" | "env" | "fallback";

export interface ForgeHubSettings {
  runpod_endpoint_id: string;
  runpod_api_key_set: boolean;
  comfy_cloud_api_key_set?: boolean;
  comfy_cloud_base_url?: string;
  chat_base_url?: string;
  chat_llm_url: string;
  chat_llm_model: string;
  chat_llm_key_set: boolean;
  enhancer_default_engine?: EnhancerEngine;
  enhancer_send_images?: boolean;
  favorite_workflows?: string[];
  favorites_only_default?: boolean;
  lang?: "en" | "it" | "es" | "pt";
  outputs_pagination_mode?: "continuous" | "paged";
  outputs_page_size?: number;
  batch_confirm_threshold?: number;
  outputs_hidden?: boolean;
  collapsed_groups?: string[];
  last_workflow_id?: string;
  runpod_s3_access_id_set: boolean;
  runpod_s3_access_secret_set: boolean;
  runpod_s3_bucket: string;
  runpod_s3_datacenter: string;
  batch_concurrency?: number;
  data_dir?: string;
  default_data_dir?: string;
  configured_data_dir?: string;
  cli_data_dir?: string;
  data_dir_source?: DataDirSource;
  data_dir_fallback?: boolean;
  data_dir_requested?: string;
  data_dir_fallback_reason?: string;
  data_dir_generation?: number;
}

export interface StorageCategoryStats {
  files: number;
  bytes: number;
}

export interface StorageCleanupSummary {
  data_dir: string;
  storage_dir: string;
  has_active_work: boolean;
  categories: {
    outputs: StorageCategoryStats;
    uploads: StorageCategoryStats;
    thumbs: StorageCategoryStats;
    database: StorageCategoryStats & { jobs: number; batches: number };
    settings: StorageCategoryStats & { exists: boolean };
  };
  favorites?: { items: number; files: number; bytes: number };
  totals_keep_settings: StorageCategoryStats;
  totals_reset_all: StorageCategoryStats;
  totals_preserve_favorites_keep_settings?: StorageCategoryStats;
  totals_preserve_favorites_reset_all?: StorageCategoryStats;
}

export interface StorageCleanupResult {
  deleted_files: number;
  deleted_bytes: number;
  skipped_errors: string[];
  keep_settings: boolean;
  preserve_favorites?: boolean;
  preserved_favorites?: number;
  settings: ForgeHubSettings;
}

export interface ExecutionStatus {
  prompt_id: string;
  status: string;
  outputs: OutputFile[];
  texts?: Record<string, string>;
  error?: string;
  remote_status?: string;
  elapsed_ms?: number;
  cost_usd?: number | null;
  bytes_downloaded?: number | null;
  bytes_total?: number | null;
  files_done?: number | null;
  files_total?: number | null;
}

export interface JobOutput extends OutputFile {
  media_type?: "image" | "video" | "audio" | "file" | string;
  exists?: boolean;
}

export interface JobRecord {
  job_id: string;
  workflow_id: string;
  workflow_name: string;
  endpoint_id: string;
  status: "queued" | "in_progress" | "downloading" | "success" | "error" | "cancelled" | string;
  remote_status?: string | null;
  created_at: number;
  started_at?: number | null;
  finished_at?: number | null;
  elapsed_ms?: number | null;
  delay_ms?: number | null;
  execution_ms?: number | null;
  download_ms?: number | null;
  cost_usd?: number | null;
  error?: string | null;
  parameters: Record<string, unknown>;
  parameters_expanded: Record<string, unknown>;
  inputs: Record<string, unknown>;
  texts: Record<string, string>;
  total_download_bytes: number;
  bytes_downloaded: number;
  bytes_total?: number | null;
  files_done: number;
  files_total: number;
  outputs: JobOutput[];
  batch_id?: string | null;
  batch_index?: number | null;
  batch_total?: number | null;
}

export interface JobListResponse {
  jobs: JobRecord[];
  total: number;
}

export interface BatchRecord {
  batch_id: string;
  workflow_id: string;
  workflow_name: string;
  endpoint_id: string;
  status: "running" | "completed" | "cancelled" | "error" | string;
  total_count: number;
  submitted_count: number;
  completed_count: number;
  failed_count: number;
  cancelled_count: number;
  active_count: number;
  max_in_flight: number;
  created_at: number;
  finished_at?: number | null;
  error?: string | null;
}

export interface BatchListResponse {
  batches: BatchRecord[];
  total: number;
}

export interface VideoProbeItem {
  filename: string;
  subfolder: string;
  file_type?: "output" | "input";
  media_type?: "video" | "image" | "audio";
  duration_s: number;
  width: number;
  height: number;
  fps: number;
  video_codec: string;
  has_audio: boolean;
  audio_codec: string;
  sample_rate: number;
  size_bytes: number;
  error?: string | null;
}

export interface VideoProbeResponse {
  items: VideoProbeItem[];
}

export type SegmentDirection = "normal" | "reverse" | "boomerang";
export type TransitionType =
  | "none"
  | "fade"
  | "fadeblack"
  | "wipeleft"
  | "wiperight"
  | "slideleft"
  | "dissolve";
export type SegmentMediaKind = "video" | "image";
export type KenBurnsEffect = "none" | "zoom_in" | "zoom_out" | "pan_left" | "pan_right";
export type TextOverlayPosition = "top" | "center" | "bottom";
export type EditorOutputFormat = "mp4" | "webm" | "gif" | "webp";
export type HwAccelMode = "auto" | "cpu" | "nvenc" | "amf" | "qsv" | "vaapi";

export interface VideoTextOverlayPayload {
  text: string;
  position: TextOverlayPosition;
  font_size: number;
  color: string;
  bg_opacity: number;
}

export interface EditorAudioTrackPayload {
  filename: string;
  subfolder: string;
  file_type?: "output" | "input";
  start_offset_s: number;
  trim_start_s: number;
  trim_end_s?: number | null;
  volume: number;
  loop: boolean;
  fade_in_s: number;
  fade_out_s: number;
  duck_video_audio: number;
}

export interface EditorCapabilitiesResponse {
  hw_encoders: string[];
  default_hw: string;
  formats: string[];
}

export interface VideoTransitionPayload {
  type: TransitionType;
  duration_s: number;
}

export interface VideoEditSegmentPayload {
  filename: string;
  subfolder: string;
  media_kind?: SegmentMediaKind;
  start_s: number;
  end_s?: number | null;
  mute?: boolean;
  speed?: number;
  direction?: SegmentDirection;
  volume?: number;
  fade_in_s?: number;
  fade_out_s?: number;
  ken_burns?: KenBurnsEffect;
  text_overlay?: VideoTextOverlayPayload | null;
  transition_out?: VideoTransitionPayload | null;
}

export interface EditorVideoRef {
  filename: string;
  subfolder: string;
  file_type?: "output" | "input";
}

export interface EditorTrimDraftPayload {
  in_s: number;
  out_s: number;
  mute: boolean;
}

export interface EditorExportSettingsPayload {
  output_filename: string;
  save_to_outputs: boolean;
  subfolder: string;
  mode: "reencode" | "copy";
  format: EditorOutputFormat;
  quality: "high" | "balanced" | "compact";
  resolution: "auto" | "first" | "1080p" | "720p";
  fit_mode: "contain" | "cover";
  include_audio: boolean;
  hw_accel?: HwAccelMode;
}

export interface EditorProjectPayload {
  app?: string;
  type?: string;
  schema_version?: number;
  project_name: string;
  saved_at?: string;
  rendered_output?: EditorVideoRef | null;
  active_source?: EditorVideoRef | null;
  sources: EditorVideoRef[];
  trim_drafts: Record<string, EditorTrimDraftPayload>;
  segments: VideoEditSegmentPayload[];
  audio_track?: EditorAudioTrackPayload | null;
  export_settings: EditorExportSettingsPayload;
}

export interface EditorProjectSummary {
  project_id: string;
  name: string;
  source_kind: "autosave" | "draft" | "output_file";
  thumbnail?: string | null;
  segment_count: number;
  total_duration_s: number;
  updated_at: number;
  created_at: number;
  output_filename?: string | null;
  output_subfolder: string;
  project_filename?: string | null;
  missing_count: number;
}

export interface EditorProjectListResponse {
  autosave: EditorProjectSummary | null;
  drafts: EditorProjectSummary[];
  output_projects: EditorProjectSummary[];
}

export interface EditorProjectLoadResponse {
  project_id?: string | null;
  name: string;
  source_kind: "autosave" | "draft" | "output_file" | "imported";
  project: EditorProjectPayload;
  resolved_sources: OutputFile[];
  missing_files: EditorVideoRef[];
}

export interface VideoRenderRequest {
  segments: VideoEditSegmentPayload[];
  output_filename?: string;
  save_to_outputs?: boolean;
  subfolder?: string;
  mode?: "reencode" | "copy";
  format?: EditorOutputFormat;
  quality?: "high" | "balanced" | "compact";
  resolution?: "auto" | "first" | "1080p" | "720p";
  fit_mode?: "contain" | "cover";
  include_audio?: boolean;
  hw_accel?: HwAccelMode;
  audio_track?: EditorAudioTrackPayload | null;
  project?: EditorProjectPayload | null;
}

export interface VideoRenderStatus {
  render_id: string;
  status: "queued" | "running" | "success" | "error" | "cancelled";
  progress: number;
  elapsed_ms: number;
  total_duration_s: number;
  output_filename: string;
  subfolder: string;
  save_to_outputs: boolean;
  output?: LibraryItem | null;
  download_url?: string | null;
  project_filename?: string | null;
  project_download_url?: string | null;
  notice?: string | null;
  error?: string | null;
}

export interface VideoExtractFrameRequest {
  filename: string;
  subfolder?: string;
  time_s: number;
  save_to_outputs?: boolean;
  output_subfolder?: string;
  output_filename?: string;
}

export interface VideoExtractFrameResponse {
  filename: string;
  subfolder: string;
  width: number;
  height: number;
  time_s: number;
  save_to_outputs: boolean;
  url: string;
  download_url: string;
  output?: LibraryItem | null;
}

export type WildcardSource = "user" | "garage" | "bundled";

export interface WildcardTreeEntry {
  key: string;
  token: string;
  source: WildcardSource;
  overridden: boolean;
  readonly: boolean;
  file: string;
  rel_file: string;
  format: "yaml" | "txt" | string;
  count: number;
  base_source?: WildcardSource | null;
  base_count?: number | null;
}

export interface WildcardTreeCounts {
  total: number;
  user: number;
  overrides: number;
  garage: number;
  bundled: number;
}

export interface WildcardTreeResponse {
  entries: WildcardTreeEntry[];
  counts: WildcardTreeCounts;
  user_dir: string;
}

export interface WildcardItem {
  text: string;
  weight: number;
  raw?: string;
}

export interface WildcardUsedBy {
  wildcards: string[];
  workflows: Array<{ id: string; name: string; field: string }>;
}

export interface WildcardEntryDetail {
  key: string;
  token: string;
  source: WildcardSource;
  overridden: boolean;
  readonly: boolean;
  file: string;
  rel_file: string;
  format: "yaml" | "txt" | string;
  items: WildcardItem[];
  base_source?: WildcardSource | null;
  base_items?: WildcardItem[] | null;
  used_by: WildcardUsedBy;
}

export interface WildcardFileResponse {
  path: string;
  rel_path: string;
  source: WildcardSource;
  readonly: boolean;
  format: "yaml" | "txt" | string;
  content: string;
}

export interface WildcardValidateResponse {
  valid: boolean;
  errors: string[];
  warnings: string[];
  keys: string[];
  duplicate_count: number;
}

export interface WildcardPreviewSample {
  seed: number;
  text: string;
  unresolved: string[];
}

export interface WildcardPreviewResponse {
  samples: WildcardPreviewSample[];
  has_unresolved: boolean;
}

export interface WildcardImportResponse {
  imported: string[];
  skipped: string[];
  renamed: Record<string, string>;
  errors: string[];
}

export interface WildcardExportResponse {
  filename: string;
  mime: string;
  content: string;
}

export interface WildcardAiGenerateResponse {
  items: WildcardItem[];
  raw_count: number;
}

export class ForgeHubClient {
  // Empty baseUrl = same-origin relative URLs (GUI served by the backend itself).
  private baseUrl: string;
  private dataDirGeneration = 1;

  constructor(baseUrl: string = "") {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  // Media URLs come back relative ("/outputs/...") — absolutize them so they
  // also work when the UI is loaded from file:// in the packaged app.
  abs(url: string): string {
    return url.startsWith("/") ? `${this.baseUrl}${url}` : url;
  }

  private absThumb(url: string | undefined): string | undefined {
    if (!url) return undefined;
    const full = this.abs(url);
    if (this.dataDirGeneration <= 1) return full;
    const sep = full.includes("?") ? "&" : "?";
    return `${full}${sep}g=${this.dataDirGeneration}`;
  }

  private absOutputItem<T extends OutputFile>(o: T): T {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    const fallbackThumb =
      o.type === "output" && /\.(mp4|webm|mov|png|jpg|jpeg|webp|gif)$/i.test(o.filename)
        ? `/outputs/${encodeURIComponent(o.filename)}/thumb${qs}`
        : undefined;
    const rawThumb = o.thumb || fallbackThumb;
    return {
      ...o,
      url: this.abs(o.url),
      thumb: this.absThumb(rawThumb),
    };
  }

  private absOutputs<T extends OutputFile>(outputs: T[] | undefined): T[] {
    return (outputs ?? []).map((o) => this.absOutputItem(o));
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`${response.status}: ${text}`);
    }
    return response.json() as Promise<T>;
  }

  async getConfig() {
    const cfg = await this.request<{
      workflow_dir: string;
      chat_enabled?: boolean;
      enhancer_default_engine?: EnhancerEngine;
      enhancer_send_images?: boolean;
      favorite_workflows?: string[];
      favorites_only_default?: boolean;
      data_dir?: string;
      default_data_dir?: string;
      data_dir_source?: DataDirSource;
      data_dir_fallback?: boolean;
      data_dir_requested?: string;
      data_dir_fallback_reason?: string;
      data_dir_generation?: number;
    }>("/config");
    if (typeof cfg.data_dir_generation === "number") {
      this.dataDirGeneration = cfg.data_dir_generation;
    }
    return cfg;
  }

  async getSettings(): Promise<ForgeHubSettings> {
    const s = await this.request<ForgeHubSettings>("/settings");
    if (typeof s.data_dir_generation === "number") {
      this.dataDirGeneration = s.data_dir_generation;
    }
    return s;
  }

  async saveSettings(
    body: Partial<ForgeHubSettings> & {
      runpod_api_key?: string;
      comfy_cloud_api_key?: string;
      comfy_cloud_base_url?: string;
      chat_llm_key?: string;
      runpod_s3_access_id?: string;
      runpod_s3_access_secret?: string;
    }
  ): Promise<ForgeHubSettings> {
    const s = await this.request<ForgeHubSettings>("/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (typeof s.data_dir_generation === "number") {
      this.dataDirGeneration = s.data_dir_generation;
    }
    return s;
  }

  async testComfyCloud(body?: {
    api_key?: string;
    base_url?: string;
  }): Promise<{ ok: boolean; base_url: string; user?: Record<string, unknown> }> {
    return this.request<{ ok: boolean; base_url: string; user?: Record<string, unknown> }>(
      "/comfy-cloud/test",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      },
    );
  }

  async listComfyCloudWorkflows(directory = "workflows/"): Promise<{ workflows: ComfyCloudRemoteWorkflow[] }> {
    const qs = new URLSearchParams({ directory });
    return this.request<{ workflows: ComfyCloudRemoteWorkflow[] }>(`/comfy-cloud/workflows?${qs}`);
  }

  async downloadComfyCloudWorkflow(path: string, fetchObjectInfo = true): Promise<InspectWorkflowResult> {
    return this.request<InspectWorkflowResult>("/comfy-cloud/workflows/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, fetch_object_info: fetchObjectInfo }),
    });
  }

  async syncComfyCloudWorkflow(workflowId: string, apply = false): Promise<SyncWorkflowResult> {
    return this.request<SyncWorkflowResult>(
      `/comfy-cloud/workflows/${encodeURIComponent(workflowId)}/sync`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apply }),
      },
    );
  }

  async deleteComfyCloudRemoteWorkflow(path: string): Promise<{ deleted: boolean; path: string }> {
    return this.request<{ deleted: boolean; path: string }>("/comfy-cloud/workflows/remote", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
  }

  async inspectWorkflow(body: {
    workflow: Record<string, unknown>;
    provider: "runpod" | "comfy_cloud";
    name?: string;
    remote_source_path?: string;
    use_comfy_object_info?: boolean;
  }): Promise<InspectWorkflowResult> {
    return this.request<InspectWorkflowResult>("/workflows/inspect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async validateWorkflow(body: {
    workflow: Record<string, unknown>;
    meta: Record<string, unknown>;
  }): Promise<WorkflowValidationResult> {
    return this.request<WorkflowValidationResult>("/workflows/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async inspectExistingWorkflow(workflowId: string): Promise<InspectWorkflowResult> {
    return this.request<InspectWorkflowResult>(
      `/workflows/${encodeURIComponent(workflowId)}/inspect`,
    );
  }

  async cloneWorkflow(
    workflowId: string,
    body?: { name?: string; id?: string },
  ): Promise<{ workflow: Record<string, unknown>; meta: Workflow }> {
    return this.request<{ workflow: Record<string, unknown>; meta: Workflow }>(
      `/workflows/${encodeURIComponent(workflowId)}/clone`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      },
    );
  }

  async createCustomWorkflow(body: {
    workflow: Record<string, unknown>;
    meta: Record<string, unknown>;
    overwrite?: boolean;
  }): Promise<Workflow> {
    return this.request<Workflow>("/workflows/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async updateCustomWorkflow(
    workflowId: string,
    body: { meta: Record<string, unknown>; workflow?: Record<string, unknown> },
  ): Promise<Workflow> {
    return this.request<Workflow>(`/workflows/custom/${encodeURIComponent(workflowId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async deleteCustomWorkflow(
    workflowId: string,
    deleteRemote = false,
  ): Promise<{ deleted: boolean; workflow_id: string; remote_deleted: boolean }> {
    const qs = new URLSearchParams({ delete_remote: deleteRemote ? "true" : "false" });
    return this.request<{ deleted: boolean; workflow_id: string; remote_deleted: boolean }>(
      `/workflows/custom/${encodeURIComponent(workflowId)}?${qs}`,
      { method: "DELETE" },
    );
  }

  async setDataDir(dataDir: string, opts?: { copySettings?: boolean }): Promise<ForgeHubSettings> {
    const s = await this.request<ForgeHubSettings>("/settings/data-dir", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data_dir: dataDir,
        copy_settings: opts?.copySettings ?? true,
      }),
    });
    if (typeof s.data_dir_generation === "number") {
      this.dataDirGeneration = s.data_dir_generation;
    }
    return s;
  }

  async getStorageCleanupSummary(): Promise<StorageCleanupSummary> {
    return this.request<StorageCleanupSummary>("/settings/storage/cleanup-summary");
  }

  async cleanupStorage(opts: {
    confirm: string;
    keepSettings: boolean;
    preserveFavorites?: boolean;
  }): Promise<StorageCleanupResult> {
    const res = await this.request<StorageCleanupResult>("/settings/storage/cleanup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirm: opts.confirm,
        keep_settings: opts.keepSettings,
        preserve_favorites: opts.preserveFavorites ?? false,
      }),
    });
    if (typeof res.settings?.data_dir_generation === "number") {
      this.dataDirGeneration = res.settings.data_dir_generation;
    }
    return res;
  }

  async getRunpodEndpoints(apiKey?: string): Promise<RunpodEndpointsResponse> {
    const qs = apiKey ? `?api_key=${encodeURIComponent(apiKey)}` : "";
    const data = await this.request<RunpodEndpointsResponse>(`/runpod/endpoints${qs}`);
    return { endpoints: data.endpoints ?? [], warnings: data.warnings };
  }

  async detectRunpodStorage(endpointId?: string, apiKey?: string): Promise<RunpodStorageDetection> {
    const params = new URLSearchParams();
    if (endpointId) params.set("endpoint_id", endpointId);
    if (apiKey) params.set("api_key", apiKey);
    const qs = params.toString() ? `?${params.toString()}` : "";
    return this.request<RunpodStorageDetection>(`/runpod/endpoint-storage${qs}`);
  }

  async updateRunpodWorkers(
    workersMax: number,
    endpointId?: string,
    apiKey?: string
  ): Promise<RunpodWorkersUpdateResponse> {
    return this.request<RunpodWorkersUpdateResponse>("/runpod/endpoint-workers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint_id: endpointId || "",
        workers_max: workersMax,
        api_key: apiKey || undefined,
      }),
    });
  }

  async listWildcards(): Promise<string[]> {
    const data = await this.request<{ wildcards: string[] }>("/wildcards");
    return data.wildcards;
  }
  async listWildcardValues(key: string): Promise<string[]> {
    const data = await this.request<{ values: string[] }>(`/wildcards/values?key=${encodeURIComponent(key)}`);
    return data.values;
  }

  async getWildcardTree(params: {
    q?: string;
    search_content?: boolean;
    source?: "all" | "user" | "overrides" | "garage" | "bundled";
    prefix?: string;
  } = {}): Promise<WildcardTreeResponse> {
    const sp = new URLSearchParams();
    if (params.q) sp.set("q", params.q);
    if (params.search_content) sp.set("search_content", "true");
    if (params.source && params.source !== "all") sp.set("source", params.source);
    if (params.prefix) sp.set("prefix", params.prefix);
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return this.request<WildcardTreeResponse>(`/wildcards/tree${qs}`);
  }

  async getWildcardEntry(key: string): Promise<WildcardEntryDetail> {
    return this.request<WildcardEntryDetail>(`/wildcards/entry?key=${encodeURIComponent(key)}`);
  }

  async saveWildcardEntry(payload: {
    key: string;
    items: Array<{ text: string; weight: number }>;
    target_file?: string;
  }): Promise<WildcardEntryDetail> {
    return this.request<WildcardEntryDetail>("/wildcards/entry", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  }

  async deleteWildcardEntry(key: string): Promise<{ deleted: string; restored_base: boolean }> {
    return this.request<{ deleted: string; restored_base: boolean }>(
      `/wildcards/entry?key=${encodeURIComponent(key)}`,
      { method: "DELETE" },
    );
  }

  async forkWildcardEntry(source_key: string, target_key?: string): Promise<WildcardEntryDetail> {
    return this.request<WildcardEntryDetail>("/wildcards/entry/fork", {
      method: "POST",
      body: JSON.stringify({ source_key, target_key: target_key || null }),
    });
  }

  async renameWildcardEntry(old_key: string, new_key: string): Promise<{ entry: WildcardEntryDetail; used_by_old: WildcardUsedBy }> {
    return this.request<{ entry: WildcardEntryDetail; used_by_old: WildcardUsedBy }>("/wildcards/entry/rename", {
      method: "POST",
      body: JSON.stringify({ old_key, new_key }),
    });
  }

  async getWildcardFile(params: { key?: string; rel_path?: string }): Promise<WildcardFileResponse> {
    const sp = new URLSearchParams();
    if (params.key) sp.set("key", params.key);
    if (params.rel_path) sp.set("rel_path", params.rel_path);
    return this.request<WildcardFileResponse>(`/wildcards/file?${sp.toString()}`);
  }

  async saveWildcardFile(rel_path: string, content: string): Promise<{ rel_path: string; keys: string[]; warnings: string[] }> {
    return this.request<{ rel_path: string; keys: string[]; warnings: string[] }>("/wildcards/file", {
      method: "PUT",
      body: JSON.stringify({ rel_path, content }),
    });
  }

  async validateWildcards(payload: {
    mode: "yaml" | "txt" | "items";
    content?: string;
    items?: Array<{ text: string; weight: number }>;
    key?: string;
  }): Promise<WildcardValidateResponse> {
    return this.request<WildcardValidateResponse>("/wildcards/validate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async previewWildcards(template: string, count = 5, seed?: number | null): Promise<WildcardPreviewResponse> {
    return this.request<WildcardPreviewResponse>("/wildcards/preview", {
      method: "POST",
      body: JSON.stringify({ template, count, seed: seed ?? null }),
    });
  }

  async importWildcards(payload: {
    filename: string;
    content: string;
    target_namespace?: string;
    conflict?: "skip" | "overwrite" | "rename";
    apply_namespace_to_yaml?: boolean;
  }): Promise<WildcardImportResponse> {
    return this.request<WildcardImportResponse>("/wildcards/import", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async exportWildcards(
    scope: "key" | "namespace" | "user_all",
    key = "",
    fmt: "yaml" | "txt" = "yaml",
  ): Promise<WildcardExportResponse> {
    const sp = new URLSearchParams({ scope, fmt });
    if (key) sp.set("key", key);
    return this.request<WildcardExportResponse>(`/wildcards/export?${sp.toString()}`);
  }

  async aiGenerateWildcards(payload: {
    instruction: string;
    key?: string;
    existing_items?: string[];
    count?: number;
    use_syntax?: boolean;
    model?: string;
  }): Promise<WildcardAiGenerateResponse> {
    return this.request<WildcardAiGenerateResponse>("/wildcards/ai-generate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  async listOutputsPage(opts: {
    limit?: number;
    offset?: number;
    kind?: "all" | "image" | "video" | "audio";
  } = {}): Promise<OutputListResponse> {
    const sp = new URLSearchParams();
    if (opts.limit !== undefined) sp.set("limit", String(opts.limit));
    if (opts.offset !== undefined) sp.set("offset", String(opts.offset));
    if (opts.kind && opts.kind !== "all") sp.set("kind", opts.kind);
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    const data = await this.request<OutputListResponse>(`/outputs${qs}`);
    const outputs = this.absOutputs(data.outputs);
    const total = typeof data.total === "number" ? data.total : outputs.length;
    const limit = typeof data.limit === "number" ? data.limit : (opts.limit ?? 200);
    const offset = typeof data.offset === "number" ? data.offset : (opts.offset ?? 0);
    const has_more = typeof data.has_more === "boolean" ? data.has_more : (offset + outputs.length) < total;
    return { outputs, total, limit, offset, has_more };
  }

  async listOutputs(limit = 200): Promise<OutputFile[]> {
    const data = await this.listOutputsPage({ limit, offset: 0 });
    return data.outputs;
  }

  async listOutputMeta(limit = 30): Promise<OutputMetaEntry[]> {
    const data = await this.request<{ entries: OutputMetaEntry[] }>(`/outputs/meta?limit=${limit}`);
    return data.entries;
  }

  async getOutputJob(o: Pick<OutputFile, "filename" | "subfolder">): Promise<OutputJobLookup> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    const data = await this.request<OutputJobLookup>(`/outputs/${encodeURIComponent(o.filename)}/job${qs}`);
    return {
      source: data.source,
      job: data.job ? this.absJob(data.job) : null,
    };
  }

  async deleteOutput(o: OutputFile): Promise<void> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    await this.request(`/outputs/${encodeURIComponent(o.filename)}${qs}`, { method: "DELETE" });
  }

  async listLibraryItems(opts: {
    q?: string;
    kind?: "all" | "image" | "video" | "audio";
    favoriteOnly?: boolean;
    excludeFavorites?: boolean;
    workflowId?: string;
    subfolder?: string;
    tag?: string;
    collectionId?: string;
    dateFrom?: number;
    dateTo?: number;
    sort?: LibrarySort;
    limit?: number;
    offset?: number;
  } = {}): Promise<LibraryListResponse> {
    const sp = new URLSearchParams();
    if (opts.q && opts.q.trim()) sp.set("q", opts.q.trim());
    if (opts.kind && opts.kind !== "all") sp.set("kind", opts.kind);
    if (opts.favoriteOnly) sp.set("favorite_only", "true");
    if (opts.excludeFavorites) sp.set("exclude_favorites", "true");
    if (opts.workflowId) sp.set("workflow_id", opts.workflowId);
    if (opts.subfolder) sp.set("subfolder", opts.subfolder);
    if (opts.tag) sp.set("tag", opts.tag);
    if (opts.collectionId) sp.set("collection_id", opts.collectionId);
    if (opts.dateFrom !== undefined) sp.set("date_from", String(opts.dateFrom));
    if (opts.dateTo !== undefined) sp.set("date_to", String(opts.dateTo));
    if (opts.sort) sp.set("sort", opts.sort);
    if (opts.limit !== undefined) sp.set("limit", String(opts.limit));
    if (opts.offset !== undefined) sp.set("offset", String(opts.offset));
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    const data = await this.request<LibraryListResponse>(`/library/items${qs}`);
    const items = this.absOutputs(data.items);
    const total = typeof data.total === "number" ? data.total : items.length;
    const limit = typeof data.limit === "number" ? data.limit : (opts.limit ?? 100);
    const offset = typeof data.offset === "number" ? data.offset : (opts.offset ?? 0);
    const has_more = typeof data.has_more === "boolean" ? data.has_more : (offset + items.length) < total;
    return { items, total, limit, offset, has_more };
  }

  async getLibraryFacets(): Promise<LibraryFacetsResponse> {
    return this.request<LibraryFacetsResponse>("/library/facets");
  }

  async getLibraryTimeline(opts: {
    q?: string;
    kind?: "all" | "image" | "video" | "audio";
    favoriteOnly?: boolean;
    excludeFavorites?: boolean;
    workflowId?: string;
    subfolder?: string;
    tag?: string;
    collectionId?: string;
    tzOffsetMinutes?: number;
  } = {}): Promise<LibraryTimelineResponse> {
    const sp = new URLSearchParams();
    if (opts.q && opts.q.trim()) sp.set("q", opts.q.trim());
    if (opts.kind && opts.kind !== "all") sp.set("kind", opts.kind);
    if (opts.favoriteOnly) sp.set("favorite_only", "true");
    if (opts.excludeFavorites) sp.set("exclude_favorites", "true");
    if (opts.workflowId) sp.set("workflow_id", opts.workflowId);
    if (opts.subfolder) sp.set("subfolder", opts.subfolder);
    if (opts.tag) sp.set("tag", opts.tag);
    if (opts.collectionId) sp.set("collection_id", opts.collectionId);
    if (opts.tzOffsetMinutes !== undefined) {
      sp.set("tz_offset_minutes", String(Math.round(opts.tzOffsetMinutes)));
    }
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return this.request<LibraryTimelineResponse>(`/library/timeline${qs}`);
  }

  async reindexLibrary(force = false): Promise<ReindexResponse> {
    const qs = force ? "?force=true" : "";
    return this.request<ReindexResponse>(`/library/reindex${qs}`, { method: "POST" });
  }

  async revealOutput(
    o: Pick<OutputFile, "filename" | "subfolder">,
    openOnHost = false
  ): Promise<RevealOutputResponse> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    return this.request<RevealOutputResponse>(
      `/outputs/${encodeURIComponent(o.filename)}/reveal${qs}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ open_on_host: openOnHost }),
      }
    );
  }

  async openOutputsDir(openOnHost = false): Promise<RevealOutputResponse> {
    return this.request<RevealOutputResponse>("/library/open-outputs-dir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ open_on_host: openOnHost }),
    });
  }

  async renameOutput(
    o: Pick<OutputFile, "filename" | "subfolder">,
    newName: string
  ): Promise<LibraryItem> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    const item = await this.request<LibraryItem>(
      `/outputs/${encodeURIComponent(o.filename)}/rename${qs}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ new_name: newName }),
      }
    );
    return this.absOutputItem(item);
  }

  async exportLibraryMedia(req: LibraryExportRequest): Promise<LibraryExportResponse> {
    return this.request<LibraryExportResponse>("/library/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  }

  async setOutputFavorite(
    o: Pick<OutputFile, "filename" | "subfolder">,
    favorite: boolean
  ): Promise<LibraryItem> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    const item = await this.request<LibraryItem>(
      `/outputs/${encodeURIComponent(o.filename)}/favorite${qs}`,
      {
        method: "PATCH",
        body: JSON.stringify({ favorite }),
      }
    );
    return this.absOutputItem(item);
  }

  async batchSetFavorite(
    items: Array<Pick<OutputFile, "filename" | "subfolder">>,
    favorite: boolean
  ): Promise<{ updated: number; favorite: boolean }> {
    return this.request<{ updated: number; favorite: boolean }>("/library/batch-favorite", {
      method: "POST",
      body: JSON.stringify({
        items: items.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" })),
        favorite,
      }),
    });
  }

  async updateOutputAnnotations(
    o: Pick<OutputFile, "filename" | "subfolder">,
    body: { notes?: string; tags?: string[] }
  ): Promise<LibraryItem> {
    const qs = o.subfolder ? `?subfolder=${encodeURIComponent(o.subfolder)}` : "";
    const item = await this.request<LibraryItem>(
      `/outputs/${encodeURIComponent(o.filename)}/annotations${qs}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      }
    );
    return this.absOutputItem(item);
  }

  async batchUpdateTags(
    items: Array<Pick<OutputFile, "filename" | "subfolder">>,
    opts: { addTags?: string[]; removeTags?: string[] }
  ): Promise<{ updated: number }> {
    return this.request<{ updated: number }>("/library/batch-tags", {
      method: "POST",
      body: JSON.stringify({
        items: items.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" })),
        add_tags: opts.addTags ?? [],
        remove_tags: opts.removeTags ?? [],
      }),
    });
  }

  async batchUpdateAnnotations(
    items: Array<Pick<OutputFile, "filename" | "subfolder">>,
    opts: {
      addTags?: string[];
      removeTags?: string[];
      addCollectionIds?: string[];
      removeCollectionIds?: string[];
      notesMode?: BatchNotesMode;
      notes?: string;
    }
  ): Promise<{ updated: number }> {
    return this.request<{ updated: number }>("/library/batch-annotations", {
      method: "POST",
      body: JSON.stringify({
        items: items.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" })),
        add_tags: opts.addTags ?? [],
        remove_tags: opts.removeTags ?? [],
        add_collection_ids: opts.addCollectionIds ?? [],
        remove_collection_ids: opts.removeCollectionIds ?? [],
        notes_mode: opts.notesMode ?? null,
        notes: opts.notes ?? null,
      }),
    });
  }

  async listCollections(): Promise<LibraryCollectionFacet[]> {
    const data = await this.request<{ collections: LibraryCollectionFacet[] }>("/library/collections");
    return data.collections ?? [];
  }

  async createCollection(name: string, description = ""): Promise<LibraryCollectionFacet> {
    return this.request<LibraryCollectionFacet>("/library/collections", {
      method: "POST",
      body: JSON.stringify({ name, description }),
    });
  }

  async updateCollection(
    collectionId: string,
    name: string,
    description?: string
  ): Promise<LibraryCollectionFacet> {
    return this.request<LibraryCollectionFacet>(
      `/library/collections/${encodeURIComponent(collectionId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ name, description }),
      }
    );
  }

  async deleteCollection(collectionId: string): Promise<void> {
    await this.request(`/library/collections/${encodeURIComponent(collectionId)}`, {
      method: "DELETE",
    });
  }

  async addItemsToCollection(
    collectionId: string,
    items: Array<Pick<OutputFile, "filename" | "subfolder">>
  ): Promise<{ updated: number }> {
    return this.request<{ updated: number }>(
      `/library/collections/${encodeURIComponent(collectionId)}/items`,
      {
        method: "POST",
        body: JSON.stringify({
          items: items.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" })),
        }),
      }
    );
  }

  async removeItemsFromCollection(
    collectionId: string,
    items: Array<Pick<OutputFile, "filename" | "subfolder">>
  ): Promise<{ removed: number }> {
    return this.request<{ removed: number }>(
      `/library/collections/${encodeURIComponent(collectionId)}/items/remove`,
      {
        method: "POST",
        body: JSON.stringify({
          items: items.map((it) => ({ filename: it.filename, subfolder: it.subfolder || "" })),
        }),
      }
    );
  }

  async listWorkflows(): Promise<Workflow[]> {
    const data = await this.request<{ workflows: Workflow[] }>("/workflows");
    return data.workflows;
  }

  async getChatModels(): Promise<{ hf: string[]; gguf: string[] }> {
    return this.request<{ hf: string[]; gguf: string[] }>("/chat/models");
  }

  async getProviderModels(url: string): Promise<string[]> {
    const data = await this.request<{ models: string[] }>(
      `/chat/provider-models?url=${encodeURIComponent(url)}`
    );
    return data.models;
  }

  async getWorkflowRaw(id: string): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>(`/workflows/${id}/raw`);
  }

  async enhancePrompt(params: EnhancePromptParams): Promise<EnhancePromptResult> {
    return this.request<EnhancePromptResult>("/prompt/enhance", {
      method: "POST",
      body: JSON.stringify(params),
    });
  }

  async chat(
    messages: ChatMessage[],
    options: ChatOptions = {},
    workflowId?: string,
    images: string[] = []
  ): Promise<ChatResult> {
    return this.request<ChatResult>("/chat", {
      method: "POST",
      body: JSON.stringify({
        backend: options.backend || "gguf",
        model: options.model || "",
        messages,
        workflow_id: workflowId,
        images,
        options: {
          max_tokens: options.max_tokens ?? 1024,
          temperature: options.temperature ?? 0.2,
          thinking: options.thinking ?? false,
        },
      }),
    });
  }

  async executeActions(
    workflowId: string,
    actions: Array<Record<string, unknown>>
  ): Promise<{ status: string; prompt_id?: string; outputs?: OutputFile[]; error?: string }> {
    const data = await this.request<{
      status: string;
      prompt_id?: string;
      outputs?: OutputFile[];
      error?: string;
    }>("/chat/actions", {
      method: "POST",
      body: JSON.stringify({ workflow_id: workflowId, actions }),
    });
    return { ...data, outputs: this.absOutputs(data.outputs) };
  }

  async executeWorkflow(
    workflowId: string,
    parameters: Record<string, unknown> = {},
    images: string[] = [],
    video?: string,
    repeatCount = 1
  ): Promise<ExecuteResult> {
    return this.request<ExecuteResult>("/execute", {
      method: "POST",
      body: JSON.stringify({
        workflow_id: workflowId,
        parameters,
        images,
        video: video ?? null,
        repeat_count: Math.max(1, Math.min(500, Math.floor(repeatCount || 1))),
      }),
    });
  }

  async listBatches(opts: { status?: string; limit?: number } = {}): Promise<BatchListResponse> {
    const sp = new URLSearchParams();
    if (opts.status) sp.set("status", opts.status);
    if (opts.limit !== undefined) sp.set("limit", String(opts.limit));
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return this.request<BatchListResponse>(`/batches${qs}`);
  }

  async cancelBatch(batchId: string, cancelActive = false): Promise<BatchRecord> {
    const qs = cancelActive ? "?cancel_active=true" : "";
    return this.request<BatchRecord>(`/batches/${encodeURIComponent(batchId)}/cancel${qs}`, {
      method: "POST",
    });
  }

  async getExecutionStatus(
    promptId: string,
    clientId?: string
  ): Promise<ExecutionStatus> {
    const params = clientId ? `?client_id=${encodeURIComponent(clientId)}` : "";
    const data = await this.request<ExecutionStatus>(`/execute/${promptId}/status${params}`);
    return { ...data, outputs: this.absOutputs(data.outputs) };
  }

  private absJob(j: JobRecord): JobRecord {
    return {
      ...j,
      outputs: (j.outputs ?? []).map((o) => ({
        ...o,
        url: this.abs(o.url),
        thumb: o.thumb ? this.absThumb(o.thumb) : o.thumb,
      })),
    };
  }

  async listJobs(opts: {
    status?: string;
    workflow_id?: string;
    q?: string;
    limit?: number;
    offset?: number;
  } = {}): Promise<JobListResponse> {
    const sp = new URLSearchParams();
    if (opts.status) sp.set("status", opts.status);
    if (opts.workflow_id) sp.set("workflow_id", opts.workflow_id);
    if (opts.q) sp.set("q", opts.q);
    if (opts.limit !== undefined) sp.set("limit", String(opts.limit));
    if (opts.offset !== undefined) sp.set("offset", String(opts.offset));
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    const data = await this.request<JobListResponse>(`/jobs${qs}`);
    return { total: data.total, jobs: (data.jobs ?? []).map((j) => this.absJob(j)) };
  }

  async getJob(jobId: string): Promise<JobRecord> {
    const data = await this.request<JobRecord>(`/jobs/${encodeURIComponent(jobId)}`);
    return this.absJob(data);
  }

  async deleteJob(jobId: string, deleteFiles = false): Promise<void> {
    const qs = deleteFiles ? "?delete_files=true" : "";
    await this.request(`/jobs/${encodeURIComponent(jobId)}${qs}`, { method: "DELETE" });
  }

  async checkInputsExist(names: string[]): Promise<Record<string, boolean>> {
    const clean = names.filter(Boolean);
    if (!clean.length) return {};
    const sp = new URLSearchParams();
    for (const n of clean) sp.append("names", n);
    const data = await this.request<{ exists: Record<string, boolean> }>(`/inputs/exists?${sp.toString()}`);
    return data.exists ?? {};
  }

  async cancelExecution(promptId: string): Promise<void> {
    await this.request(`/execute/${promptId}/cancel`, { method: "POST" });
  }

  async uploadImage(file: File): Promise<{ filename: string; url: string }> {
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`${this.baseUrl}/upload`, {
      method: "POST",
      body: form,
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`${response.status}: ${text}`);
    }
    const data = (await response.json()) as { filename: string; url: string };
    return { ...data, url: this.abs(data.url) };
  }

  async probeVideos(
    items: Array<{ filename: string; subfolder?: string; file_type?: "output" | "input" }>
  ): Promise<VideoProbeResponse> {
    return this.request<VideoProbeResponse>("/video-editor/probe", {
      method: "POST",
      body: JSON.stringify({
        items: items.map((it) => ({
          filename: it.filename,
          subfolder: it.subfolder || "",
          file_type: it.file_type || "output",
        })),
      }),
    });
  }

  async startVideoRender(req: VideoRenderRequest): Promise<VideoRenderStatus> {
    const data = await this.request<VideoRenderStatus>("/video-editor/render", {
      method: "POST",
      body: JSON.stringify(req),
    });
    return this.absRenderStatus(data);
  }

  async getVideoRenderStatus(renderId: string): Promise<VideoRenderStatus> {
    const data = await this.request<VideoRenderStatus>(
      `/video-editor/jobs/${encodeURIComponent(renderId)}`
    );
    return this.absRenderStatus(data);
  }

  async cancelVideoRender(renderId: string): Promise<VideoRenderStatus> {
    const data = await this.request<VideoRenderStatus>(
      `/video-editor/jobs/${encodeURIComponent(renderId)}/cancel`,
      { method: "POST" }
    );
    return this.absRenderStatus(data);
  }

  private absRenderStatus(status: VideoRenderStatus): VideoRenderStatus {
    return {
      ...status,
      output: status.output ? this.absOutputItem(status.output) : null,
      download_url: status.download_url ? this.abs(status.download_url) : null,
      project_download_url: status.project_download_url
        ? this.abs(status.project_download_url)
        : null,
    };
  }

  private absProjectSummary(summary: EditorProjectSummary): EditorProjectSummary {
    return {
      ...summary,
      thumbnail: summary.thumbnail ? this.absThumb(summary.thumbnail) ?? null : null,
    };
  }

  private absProjectLoad(res: EditorProjectLoadResponse): EditorProjectLoadResponse {
    return {
      ...res,
      resolved_sources: this.absOutputs(res.resolved_sources),
    };
  }

  async listEditorProjects(): Promise<EditorProjectListResponse> {
    const data = await this.request<EditorProjectListResponse>("/video-editor/projects");
    return {
      autosave: data.autosave ? this.absProjectSummary(data.autosave) : null,
      drafts: (data.drafts ?? []).map((d) => this.absProjectSummary(d)),
      output_projects: (data.output_projects ?? []).map((o) => this.absProjectSummary(o)),
    };
  }

  async saveEditorProject(
    name: string,
    project: EditorProjectPayload,
    projectId?: string | null
  ): Promise<EditorProjectSummary> {
    const data = await this.request<EditorProjectSummary>("/video-editor/projects", {
      method: "POST",
      body: JSON.stringify({
        project_id: projectId ?? null,
        name,
        project,
      }),
    });
    return this.absProjectSummary(data);
  }

  async saveEditorAutosave(project: EditorProjectPayload): Promise<EditorProjectSummary> {
    const data = await this.request<EditorProjectSummary>("/video-editor/autosave", {
      method: "PUT",
      body: JSON.stringify(project),
    });
    return this.absProjectSummary(data);
  }

  async clearEditorAutosave(): Promise<void> {
    await this.request("/video-editor/autosave", { method: "DELETE" });
  }

  async loadEditorProject(projectId: string): Promise<EditorProjectLoadResponse> {
    const data = await this.request<EditorProjectLoadResponse>(
      `/video-editor/projects/${encodeURIComponent(projectId)}`
    );
    return this.absProjectLoad(data);
  }

  async deleteEditorProject(projectId: string): Promise<void> {
    await this.request(`/video-editor/projects/${encodeURIComponent(projectId)}`, {
      method: "DELETE",
    });
  }

  async loadEditorProjectFromOutput(
    o: Pick<OutputFile, "filename" | "subfolder">
  ): Promise<EditorProjectLoadResponse> {
    const sp = new URLSearchParams({ filename: o.filename });
    if (o.subfolder) sp.set("subfolder", o.subfolder);
    const data = await this.request<EditorProjectLoadResponse>(
      `/video-editor/projects/from-output?${sp.toString()}`
    );
    return this.absProjectLoad(data);
  }

  async importEditorProject(
    rawProject: Record<string, unknown>
  ): Promise<EditorProjectLoadResponse> {
    const data = await this.request<EditorProjectLoadResponse>("/video-editor/projects/import", {
      method: "POST",
      body: JSON.stringify({ project: rawProject }),
    });
    return this.absProjectLoad(data);
  }

  outputProjectDownloadUrl(o: Pick<OutputFile, "filename" | "subfolder">): string {
    const sp = new URLSearchParams({ filename: o.filename });
    if (o.subfolder) sp.set("subfolder", o.subfolder);
    return this.abs(`/video-editor/projects/from-output/download?${sp.toString()}`);
  }

  getVideoFilmstripUrl(o: Pick<OutputFile, "filename" | "subfolder">, frames = 10): string {
    const sp = new URLSearchParams({
      filename: o.filename,
      frames: String(frames),
    });
    if (o.subfolder) sp.set("subfolder", o.subfolder);
    if (this.dataDirGeneration > 1) sp.set("g", String(this.dataDirGeneration));
    return this.abs(`/video-editor/filmstrip?${sp.toString()}`);
  }

  async extractVideoFrame(req: VideoExtractFrameRequest): Promise<VideoExtractFrameResponse> {
    const res = await this.request<VideoExtractFrameResponse>("/video-editor/extract-frame", {
      method: "POST",
      body: JSON.stringify(req),
    });
    return {
      ...res,
      url: this.abs(res.url),
      download_url: this.abs(res.download_url),
      output: res.output ? this.absOutputItem(res.output) : null,
    };
  }

  async getVideoEditorCapabilities(): Promise<EditorCapabilitiesResponse> {
    return this.request<EditorCapabilitiesResponse>("/video-editor/capabilities");
  }
}
