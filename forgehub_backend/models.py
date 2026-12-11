"""Pydantic models for ForgeHub API."""

from typing import Any, Literal

from pydantic import BaseModel, Field


class WorkflowParameter(BaseModel):
    key: str
    label: str = ""
    type: str = "text"  # text | int | float | select | images | video
    target: str = "job"  # "job" | "node:<id>:<widget>" | "prompt" (appended to prompt)
    role: str | None = None  # v2 semantic role (see param_roles.VALID_ROLES); None = infer from legacy key/type
    widget: str | None = None  # optional display control override (aspect_ratio, searchable_select, chips, toggle, textarea, wildcard_textarea, input, select)
    section: str | None = None  # optional form section override (Prompt, Generation, Post-processing, Parameters)
    wildcard_prefix: str | None = None
    prepend: bool | None = None
    splits: list[str] = Field(default_factory=list)
    cast: str | None = None  # optional "int" | "float"
    parent: str | None = None
    options: list[str] = Field(default_factory=list)
    max: int | None = None
    default: Any = None


class WorkflowMeta(BaseModel):
    id: str
    name: str
    category: str = "other"
    description: str = ""
    tags: list[str] = Field(default_factory=list)
    parameters: list[dict[str, Any]] = Field(default_factory=list)
    outputs: list[str] = Field(default_factory=list)
    format: str = "api"
    handler: str = ""
    remote_file: str = ""
    endpoint_id: str = ""  # optional RunPod endpoint override (multi-image setups)
    endpoint_name: str = ""  # name pattern resolved to a live endpoint id at submit time
    requires_endpoint: bool = False  # set when meta declares endpoint_id (even empty): hidden until configured
    public_endpoint: bool = False  # RunPod Public Endpoint (no ComfyUI graph; output is output.result)
    price_hint: str = ""  # static per-use price shown in UI (PEs bill fixed prices, not GPU time)
    order: int | None = None  # sort weight inside the sidebar group (lower first)
    bypass_groups: dict[str, list[str]] = Field(default_factory=dict)  # group name → node ids removed when enable_<name>="off"
    provider: Literal["runpod", "comfy_cloud"] = "runpod"
    comfy_cloud_url: str = ""
    remote_source_path: str = ""
    base_workflow_id: str = ""
    is_custom: bool = False
    schema_version: int = 1  # 2 = parameters carry explicit `role`; custom (Studio) workflows are always 2


class WorkflowListResponse(BaseModel):
    workflows: list[WorkflowMeta]


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    backend: str = "gguf"
    model: str = ""
    messages: list[ChatMessage]
    workflow_id: str | None = None
    images: list[str] = Field(default_factory=list)
    options: dict[str, Any] = Field(default_factory=dict)


class ChatChoice(BaseModel):
    label: str
    send: str


class ChatResponse(BaseModel):
    thinking: str = ""
    message: str = ""
    actions: list[dict[str, Any]] = Field(default_factory=list)
    choices: list[ChatChoice] = Field(default_factory=list)


class EnhancePromptRequest(BaseModel):
    workflow_id: str
    prompt: str
    vl_preset: str = ""
    seconds: str | int | None = None
    camera_tag: str = ""
    style_tag: str = ""
    style: str = ""
    images: list[str] = Field(default_factory=list)
    use_vision: bool | None = None
    model: str = ""


class EnhancePromptResponse(BaseModel):
    prompt: str
    enhanced_prompt: str
    used_vision: bool = False
    warning: str | None = None


class ExecuteRequest(BaseModel):
    workflow_id: str
    parameters: dict[str, Any] = Field(default_factory=dict)
    images: list[str] = Field(default_factory=list)
    video: str | None = None
    extra_data: dict[str, Any] = Field(default_factory=dict)
    client_id: str | None = None
    repeat_count: int = Field(default=1, ge=1, le=500)
    max_in_flight: int | None = Field(default=None, ge=1, le=50)


class ExecuteResponse(BaseModel):
    prompt_id: str
    status: str
    batch_id: str | None = None
    total_count: int = 1


class OutputFile(BaseModel):
    filename: str
    subfolder: str
    type: str
    url: str
    remote_url: str | None = None  # original Public Endpoint URL (chaining inputs; expires ~7d)
    thumb: str | None = None
    size: int | None = None
    mtime: float | None = None
    is_favorite: bool = False
    favorited_at: float | None = None
    media_type: str | None = None
    job_id: str | None = None
    workflow_id: str | None = None
    workflow_name: str | None = None
    prompt_snippet: str | None = None
    meta_source: str | None = None
    tags: list[str] = Field(default_factory=list)
    notes: str = ""
    collection_ids: list[str] = Field(default_factory=list)
    duration_s: float | None = None
    width: int | None = None
    height: int | None = None
    has_audio: bool | None = None
    has_editor_project: bool = False


class LibraryItem(OutputFile):
    media_type: str = "image"
    is_favorite: bool = False
    workflow_id: str = ""
    workflow_name: str = ""
    prompt_snippet: str = ""
    meta_source: str = "none"


class LibraryListResponse(BaseModel):
    items: list[LibraryItem] = Field(default_factory=list)
    total: int = 0
    limit: int = 100
    offset: int = 0
    has_more: bool = False


class LibraryWorkflowFacet(BaseModel):
    workflow_id: str
    workflow_name: str
    count: int


class LibrarySubfolderFacet(BaseModel):
    subfolder: str
    count: int


class LibraryTagFacet(BaseModel):
    tag: str
    count: int


class LibraryCollectionFacet(BaseModel):
    collection_id: str
    name: str
    description: str = ""
    count: int = 0


class LibraryFacetsResponse(BaseModel):
    total: int = 0
    total_bytes: int = 0
    favorites: int = 0
    by_kind: dict[str, int] = Field(default_factory=dict)
    workflows: list[LibraryWorkflowFacet] = Field(default_factory=list)
    subfolders: list[LibrarySubfolderFacet] = Field(default_factory=list)
    tags: list[LibraryTagFacet] = Field(default_factory=list)
    collections: list[LibraryCollectionFacet] = Field(default_factory=list)
    unlinked_count: int = 0


class LibraryTimelineDay(BaseModel):
    day: str
    count: int


class LibraryTimelineMonth(BaseModel):
    month: str
    count: int
    days: list[LibraryTimelineDay] = Field(default_factory=list)


class LibraryTimelineYear(BaseModel):
    year: int
    count: int
    months: list[LibraryTimelineMonth] = Field(default_factory=list)


class LibraryTimelineResponse(BaseModel):
    total: int = 0
    years: list[LibraryTimelineYear] = Field(default_factory=list)


class FavoriteToggleRequest(BaseModel):
    favorite: bool


class BatchFavoriteItem(BaseModel):
    filename: str
    subfolder: str = ""


class BatchFavoriteRequest(BaseModel):
    items: list[BatchFavoriteItem] = Field(default_factory=list)
    favorite: bool


class MediaAnnotationsRequest(BaseModel):
    notes: str | None = None
    tags: list[str] | None = None


class BatchTagsRequest(BaseModel):
    items: list[BatchFavoriteItem] = Field(default_factory=list)
    add_tags: list[str] = Field(default_factory=list)
    remove_tags: list[str] = Field(default_factory=list)


class BatchAnnotationsRequest(BaseModel):
    items: list[BatchFavoriteItem] = Field(default_factory=list)
    add_tags: list[str] = Field(default_factory=list)
    remove_tags: list[str] = Field(default_factory=list)
    add_collection_ids: list[str] = Field(default_factory=list)
    remove_collection_ids: list[str] = Field(default_factory=list)
    notes_mode: Literal["append", "replace", "clear"] | None = None
    notes: str | None = None


class CollectionCreateRequest(BaseModel):
    name: str
    description: str = ""


class CollectionUpdateRequest(BaseModel):
    name: str
    description: str | None = None


class CollectionItemsRequest(BaseModel):
    items: list[BatchFavoriteItem] = Field(default_factory=list)


class RevealOutputRequest(BaseModel):
    open_on_host: bool = False


class RevealOutputResponse(BaseModel):
    path: str
    revealed: bool = False


class RenameOutputRequest(BaseModel):
    new_name: str


class LibraryExportRequest(BaseModel):
    destination_dir: str
    scope: Literal["items", "favorites", "collection"] = "items"
    items: list[BatchFavoriteItem] = Field(default_factory=list)
    collection_id: str | None = None
    include_meta: bool = False
    conflict: Literal["skip", "rename"] = "skip"


class LibraryExportResponse(BaseModel):
    destination_dir: str
    copied: int = 0
    skipped: int = 0
    errors: list[str] = Field(default_factory=list)
    total_bytes: int = 0


class ReindexResponse(BaseModel):
    scanned: int = 0
    indexed: int = 0
    updated: int = 0
    removed: int = 0
    total: int = 0


class ExecutionStatus(BaseModel):
    prompt_id: str
    status: str
    outputs: list[OutputFile] = Field(default_factory=list)
    texts: dict[str, str] = Field(default_factory=dict)  # node_id → ShowText content (prompt trace)
    error: str | None = None
    remote_status: str | None = None
    elapsed_ms: int | None = None
    cost_usd: float | None = None
    bytes_downloaded: int | None = None
    bytes_total: int | None = None
    files_done: int | None = None
    files_total: int | None = None


class JobOutput(BaseModel):
    filename: str
    subfolder: str = ""
    type: str = "output"
    url: str
    remote_url: str | None = None
    thumb: str | None = None
    size: int | None = None
    mtime: float | None = None
    media_type: str = "image"  # image | video | audio | file
    exists: bool = True


class JobRecord(BaseModel):
    job_id: str
    workflow_id: str
    workflow_name: str = ""
    endpoint_id: str = ""
    provider: str = "runpod"
    status: str  # queued | in_progress | downloading | success | error | cancelled
    remote_status: str | None = None
    created_at: float
    started_at: float | None = None
    finished_at: float | None = None
    elapsed_ms: int | None = None
    delay_ms: int | None = None
    execution_ms: int | None = None
    download_ms: int | None = None
    cost_usd: float | None = None
    error: str | None = None
    parameters: dict[str, Any] = Field(default_factory=dict)
    parameters_expanded: dict[str, Any] = Field(default_factory=dict)
    inputs: dict[str, Any] = Field(default_factory=dict)
    texts: dict[str, str] = Field(default_factory=dict)
    total_download_bytes: int = 0
    bytes_downloaded: int = 0
    bytes_total: int | None = None
    files_done: int = 0
    files_total: int = 0
    outputs: list[JobOutput] = Field(default_factory=list)
    batch_id: str | None = None
    batch_index: int | None = None
    batch_total: int | None = None


class JobListResponse(BaseModel):
    jobs: list[JobRecord] = Field(default_factory=list)
    total: int = 0


class BatchRecord(BaseModel):
    batch_id: str
    workflow_id: str
    workflow_name: str = ""
    endpoint_id: str = ""
    provider: str = "runpod"
    status: str  # running | completed | cancelled | error
    total_count: int
    submitted_count: int = 0
    completed_count: int = 0
    failed_count: int = 0
    cancelled_count: int = 0
    active_count: int = 0
    max_in_flight: int = 1
    created_at: float
    finished_at: float | None = None
    error: str | None = None
    request: dict[str, Any] = Field(default_factory=dict)


class BatchListResponse(BaseModel):
    batches: list[BatchRecord] = Field(default_factory=list)
    total: int = 0


class OutputJobResponse(BaseModel):
    source: Literal["job_store", "embedded_meta", "none"]
    job: JobRecord | None = None
    has_editor_project: bool = False
    project_filename: str | None = None


class UpdateEndpointWorkersRequest(BaseModel):
    endpoint_id: str = ""
    workers_max: int = Field(..., ge=1, le=50)
    api_key: str | None = None


class VideoRef(BaseModel):
    filename: str
    subfolder: str = ""
    file_type: Literal["output", "input"] = "output"


class VideoProbeRequest(BaseModel):
    items: list[VideoRef] = Field(default_factory=list)


class VideoProbeItem(BaseModel):
    filename: str
    subfolder: str = ""
    file_type: Literal["output", "input"] = "output"
    media_type: Literal["video", "image", "audio"] = "video"
    duration_s: float = 0.0
    width: int = 0
    height: int = 0
    fps: float = 0.0
    video_codec: str = ""
    has_audio: bool = False
    audio_codec: str = ""
    sample_rate: int = 0
    size_bytes: int = 0
    error: str | None = None


class VideoProbeResponse(BaseModel):
    items: list[VideoProbeItem] = Field(default_factory=list)


class VideoTransition(BaseModel):
    type: Literal["none", "fade", "fadeblack", "wipeleft", "wiperight", "slideleft", "dissolve"] = "none"
    duration_s: float = Field(default=0.5, ge=0.0, le=5.0)


SegmentDirection = Literal["normal", "reverse", "boomerang"]
TransitionType = Literal["none", "fade", "fadeblack", "wipeleft", "wiperight", "slideleft", "dissolve"]
SegmentMediaKind = Literal["video", "image"]
KenBurnsEffect = Literal["none", "zoom_in", "zoom_out", "pan_left", "pan_right"]
TextOverlayPosition = Literal["top", "center", "bottom"]
EditorOutputFormat = Literal["mp4", "webm", "gif", "webp"]
HwAccelMode = Literal["auto", "cpu", "nvenc", "amf", "qsv", "vaapi"]


class VideoTextOverlay(BaseModel):
    text: str = ""
    position: TextOverlayPosition = "bottom"
    font_size: int = Field(default=36, ge=14, le=120)
    color: str = "#ffffff"
    bg_opacity: float = Field(default=0.55, ge=0.0, le=1.0)


class EditorAudioTrack(BaseModel):
    filename: str
    subfolder: str = ""
    file_type: Literal["output", "input"] = "output"
    start_offset_s: float = Field(default=0.0, ge=0.0)
    trim_start_s: float = Field(default=0.0, ge=0.0)
    trim_end_s: float | None = None
    volume: float = Field(default=0.8, ge=0.0, le=2.0)
    loop: bool = False
    fade_in_s: float = Field(default=0.0, ge=0.0, le=15.0)
    fade_out_s: float = Field(default=0.0, ge=0.0, le=15.0)
    duck_video_audio: float = Field(default=0.35, ge=0.0, le=1.0)


class EditorCapabilitiesResponse(BaseModel):
    hw_encoders: list[str] = Field(default_factory=list)
    default_hw: str = "cpu"
    formats: list[str] = Field(default_factory=lambda: ["mp4", "webm", "gif", "webp"])


class VideoEditSegment(BaseModel):
    filename: str
    subfolder: str = ""
    media_kind: SegmentMediaKind = "video"
    start_s: float = 0.0
    end_s: float | None = None
    mute: bool = False
    speed: float = Field(default=1.0, ge=0.25, le=4.0)
    direction: SegmentDirection = "normal"
    volume: float = Field(default=1.0, ge=0.0, le=2.0)
    fade_in_s: float = Field(default=0.0, ge=0.0, le=10.0)
    fade_out_s: float = Field(default=0.0, ge=0.0, le=10.0)
    ken_burns: KenBurnsEffect = "none"
    text_overlay: VideoTextOverlay | None = None
    transition_out: VideoTransition | None = None


class EditorTrimDraftPayload(BaseModel):
    in_s: float = 0.0
    out_s: float = 0.0
    mute: bool = False


class EditorExportSettingsPayload(BaseModel):
    output_filename: str = ""
    save_to_outputs: bool = True
    subfolder: str = "edited"
    mode: Literal["reencode", "copy"] = "reencode"
    format: EditorOutputFormat = "mp4"
    quality: Literal["high", "balanced", "compact"] = "balanced"
    resolution: Literal["auto", "first", "1080p", "720p"] = "auto"
    fit_mode: Literal["contain", "cover"] = "contain"
    include_audio: bool = True
    hw_accel: HwAccelMode = "auto"


class EditorProjectPayload(BaseModel):
    app: str = "forgehub"
    type: str = "video_editor_project"
    schema_version: int = 1
    project_name: str = ""
    saved_at: str = ""
    rendered_output: VideoRef | None = None
    active_source: VideoRef | None = None
    sources: list[VideoRef] = Field(default_factory=list)
    trim_drafts: dict[str, EditorTrimDraftPayload] = Field(default_factory=dict)
    segments: list[VideoEditSegment] = Field(default_factory=list)
    audio_track: EditorAudioTrack | None = None
    export_settings: EditorExportSettingsPayload = Field(default_factory=EditorExportSettingsPayload)


class EditorProjectSaveRequest(BaseModel):
    project_id: str | None = None
    name: str
    project: EditorProjectPayload


class EditorProjectImportRequest(BaseModel):
    project: dict[str, Any]


class EditorProjectSummary(BaseModel):
    project_id: str
    name: str
    source_kind: Literal["autosave", "draft", "output_file"]
    thumbnail: str | None = None
    segment_count: int = 0
    total_duration_s: float = 0.0
    updated_at: float = 0.0
    created_at: float = 0.0
    output_filename: str | None = None
    output_subfolder: str = ""
    project_filename: str | None = None
    missing_count: int = 0


class EditorProjectListResponse(BaseModel):
    autosave: EditorProjectSummary | None = None
    drafts: list[EditorProjectSummary] = Field(default_factory=list)
    output_projects: list[EditorProjectSummary] = Field(default_factory=list)


class EditorProjectLoadResponse(BaseModel):
    project_id: str | None = None
    name: str = ""
    source_kind: Literal["autosave", "draft", "output_file", "imported"] = "imported"
    project: EditorProjectPayload
    resolved_sources: list[OutputFile] = Field(default_factory=list)
    missing_files: list[VideoRef] = Field(default_factory=list)


class VideoRenderRequest(BaseModel):
    segments: list[VideoEditSegment] = Field(default_factory=list)
    output_filename: str = ""
    save_to_outputs: bool = True
    subfolder: str = "edited"
    mode: Literal["reencode", "copy"] = "reencode"
    format: EditorOutputFormat = "mp4"
    quality: Literal["high", "balanced", "compact"] = "balanced"
    resolution: Literal["auto", "first", "1080p", "720p"] = "auto"
    fit_mode: Literal["contain", "cover"] = "contain"
    include_audio: bool = True
    hw_accel: HwAccelMode = "auto"
    audio_track: EditorAudioTrack | None = None
    project: EditorProjectPayload | None = None


class VideoRenderStatus(BaseModel):
    render_id: str
    status: Literal["queued", "running", "success", "error", "cancelled"]
    progress: float = 0.0
    elapsed_ms: int = 0
    total_duration_s: float = 0.0
    output_filename: str = ""
    subfolder: str = ""
    save_to_outputs: bool = True
    output: LibraryItem | None = None
    download_url: str | None = None
    project_filename: str | None = None
    project_download_url: str | None = None
    notice: str | None = None
    error: str | None = None


class VideoExtractFrameRequest(BaseModel):
    filename: str
    subfolder: str = ""
    time_s: float = Field(default=0.0, ge=0.0)
    save_to_outputs: bool = True
    output_subfolder: str = "frames"
    output_filename: str = ""


class VideoExtractFrameResponse(BaseModel):
    filename: str
    subfolder: str = ""
    width: int = 0
    height: int = 0
    time_s: float = 0.0
    save_to_outputs: bool = True
    url: str
    download_url: str
    output: LibraryItem | None = None


class WildcardItemPayload(BaseModel):
    text: str
    weight: float = 1.0


class WildcardEntrySaveRequest(BaseModel):
    key: str
    items: list[WildcardItemPayload] = Field(default_factory=list)
    target_file: str | None = None


class WildcardForkRequest(BaseModel):
    source_key: str
    target_key: str | None = None


class WildcardRenameRequest(BaseModel):
    old_key: str
    new_key: str


class WildcardFileSaveRequest(BaseModel):
    rel_path: str
    content: str


class WildcardValidateRequest(BaseModel):
    mode: Literal["yaml", "txt", "items"]
    content: str | None = None
    items: list[WildcardItemPayload] | None = None
    key: str | None = None


class WildcardPreviewRequest(BaseModel):
    template: str
    count: int = 5
    seed: int | None = None


class WildcardImportRequest(BaseModel):
    filename: str
    content: str
    target_namespace: str = "custom"
    conflict: Literal["skip", "overwrite", "rename"] = "rename"
    apply_namespace_to_yaml: bool = False


class WildcardAiGenerateRequest(BaseModel):
    instruction: str
    key: str = ""
    existing_items: list[str] = Field(default_factory=list)
    count: int = 10
    use_syntax: bool = False
    model: str = ""
