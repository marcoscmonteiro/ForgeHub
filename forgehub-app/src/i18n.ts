import { createContext, useContext } from "react";

export type Language = "en" | "it" | "es";

export const LANGUAGES: Array<{ id: Language; label: string }> = [
  { id: "en", label: "English" },
  { id: "it", label: "Italiano" },
  { id: "es", label: "Español" },
];

const LANG_KEY = "forgehub.lang";

export function getStoredLang(): Language {
  const v = localStorage.getItem(LANG_KEY);
  return v === "it" || v === "es" ? v : "en";
}

export function storeLang(l: Language) {
  localStorage.setItem(LANG_KEY, l);
}

export interface Translations {
  appName: string;
  tagline: string;
  language: string;

  // App chrome
  execute: string;
  outputsTitle: string;
  hideOutputs: string;
  showOutputs: string;
  outputsHiddenNotice: string;
  filter_all: string;
  filter_image: string;
  filter_video: string;
  filter_audio: string;
  promptAssist: string;
  settings: string;
  library: string;
  jobsGenerating: string;
  jobsQueued: string;
  jobsDownloading: string;
  jobsHistory: string;
  jobsActive: string;
  jobsCancelAll: string;
  jobsAll: string;
  jobsSuccess: string;
  jobsError: string;
  jobsCancelled: string;
  jobsSearch: string;
  jobsEmpty: string;
  importToForm: string;
  usePromptOnly: string;
  openFullHistory: string;
  fileRemoved: string;
  downloadSize: string;
  execTime: string;
  parametersLabel: string;
  missingInputsNotice: string;
  workflowMissingNotice: string;
  resetDefaults: string;
  resetDefaultsTitle: string;
  stop: string;
  loadingWorkflows: string;
  outputsEmpty: string;

  // Sidebar
  searchWorkflows: string;
  noWorkflows: string;
  favoritesOnly: string;
  addFavorite: string;
  removeFavorite: string;
  noFavoriteWorkflows: string;
  showAllWorkflows: string;
  workflowsSection: string;
  favoritesOnlyDefaultLabel: string;
  favoritesOnlyDefaultHint: string;
  categories: { agent: string; video: string; image: string; audio: string; other: string };

  // RecipeForm
  secPrompt: string;
  secEnhancer: string;
  secGeneration: string;
  secPost: string;
  secParameters: string;
  enhancerBadge: string;
  enhancerBadgeLlm: string;
  enhancerModeOff: string;
  enhancerModeQwenvl: string;
  enhancerModeLlm: string;
  enhancerModeLlmUnavailable: string;
  enhancerPreviewBtn: string;
  enhancerPreviewing: string;
  enhancerDefaultEngine: string;
  enhancerDefaultEngineHint: string;
  enhancerSendImages: string;
  enhancerSendImagesHint: string;
  history: string;
  historyLoading: string;
  historyEmpty: string;
  noPrompt: string;
  promptTrace: string;
  traceFills: string;
  traceBody: string;
  uploadVideo: string;
  changeVideo: string;
  uploadAudio: string;
  changeAudio: string;
  noParams: string;

  // Outputs gallery
  selectMultiple: string;
  exitSelection: string;
  selectAll: string;
  deselectAll: string;
  download: string;
  cancel: string;
  delete: string;
  deleting: string;
  useAsInput: string;
  outputsEmptyLib: string;
  previous: string;
  next: string;
  capturing: string;
  setCurrentFrame: string;
  setLastFrame: string;
  useAsRef: string;
  openViewer: string;
  generationDetails: string;
  toggleDetails: string;
  copy: string;
  copied: string;
  promptApplied: string;
  noJobMetadata: string;
  embeddedMetaBadge: string;
  inputsUsed: string;
  jobOutputs: string;
  openInHistory: string;
  removeFromHistory: string;
  removeFromHistoryConfirm: string;
  promptLabel: string;
  expandedPromptLabel: string;
  fileSizeLabel: string;
  createdAtLabel: string;
  galleryModeLabel: string;
  galleryModeContinuous: string;
  galleryModePaged: string;
  galleryPageSize: string;
  loadMore: string;
  loadingMore: string;
  pageOf: string;
  prevPage: string;
  nextPage: string;
  repeatCountTitle: string;
  batchLabel: string;
  batchStopRemaining: string;
  batchStopRemainingTitle: string;
  batchSettingsLabel: string;
  batchConcurrencyLabel: string;
  batchConfirmLabel: string;
  batchConfirmHint: string;
  batchConfirmPrompt: string;

  // Settings
  runpodServerless: string;
  apiKey: string;
  apiKeySet: string;
  getApiKey: string;
  endpointId: string;
  detect: string;
  detecting: string;
  noEndpoints: string;
  pickEndpoint: string;
  chatLlm: string;
  service: string;
  openaiCompat: string;
  selectModel: string;
  customModel: string;
  saveKeyHint: string;
  runpodKeyHint: string;
  s3Section: string;
  s3Hint: string;
  s3AccessId: string;
  s3AccessSecret: string;
  s3Volume: string;
  s3Datacenter: string;
  s3Detect: string;
  s3Detecting: string;
  s3AutoFilled: string;
  s3NoVolume: string;
  s3EndpointNotFound: string;
  save: string;
  saving: string;
  close: string;

  // Settings layout & RunPod concurrency
  settingsGroupLocal: string;
  settingsGroupRemote: string;
  settingsTabLocal: string;
  settingsTabStorage: string;
  settingsTabRunpod: string;
  settingsTabLlm: string;
  settingsUnsavedChanges: string;
  settingsLocalAutoSaved: string;
  settingsStatusConfigured: string;
  settingsStatusKeyMissing: string;
  batchConfirmSection: string;
  appUpdatesSection: string;
  runpodConcurrencySection: string;
  runpodModeServerless: string;
  runpodModePod: string;
  runpodRemoteWorkersLabel: string;
  runpodRemoteWorkersBadge: string;
  runpodCheckEndpoint: string;
  runpodMatchRemote: string;
  runpodSetToOne: string;
  runpodPodConcurrencyHint: string;
  runpodAboveRemoteHint: string;
  runpodHighConcurrencyHint: string;
  runpodRemoteScaleTitle: string;
  runpodRemoteScaleHint: string;
  runpodSyncLocalCheckbox: string;
  runpodApplyRemoteWorkers: string;
  runpodApplyingRemoteWorkers: string;
  runpodApplyRemoteConfirm: string;
  runpodApplyRemoteDone: string;

  // Data storage directory
  dataDirSection: string;
  dataDirActive: string;
  dataDirInputLabel: string;
  dataDirPlaceholder: string;
  dataDirBrowse: string;
  dataDirApply: string;
  dataDirApplying: string;
  dataDirResetDefault: string;
  dataDirCopySettings: string;
  dataDirCopySettingsHint: string;
  dataDirChangedNotice: string;
  dataDirSourceDefault: string;
  dataDirSourceCustom: string;
  dataDirSourceCli: string;
  dataDirSourceEnv: string;
  dataDirSourceFallback: string;
  dataDirCliHint: string;
  dataDirFallbackBanner: string;
  dataDirFallbackReason: string;
  dataDirOpenSettings: string;

  // Storage cleanup
  storageCleanupButton: string;
  storageCleanupTitle: string;
  storageCleanupWarning: string;
  storageCleanupBaseDir: string;
  storageCleanupLoading: string;
  storageCleanupOutputs: string;
  storageCleanupUploads: string;
  storageCleanupThumbs: string;
  storageCleanupDatabase: string;
  storageCleanupDatabaseDetail: string;
  storageCleanupSettings: string;
  storageCleanupTotal: string;
  storageCleanupPreservedHint: string;
  storageCleanupKeepSettings: string;
  storageCleanupKeepSettingsHint: string;
  storageCleanupActiveBlocked: string;
  storageCleanupConfirmLabel: string;
  storageCleanupConfirmPlaceholder: string;
  storageCleanupConfirmButton: string;
  storageCleanupRunning: string;
  storageCleanupDone: string;
  storageCleanupSkipped: string;
  storageCleanupFilesCount: string;

  // Updates
  updateAvailable: string;
  updateDownload: string;
  updateDetails: string;
  updateCheck: string;
  updateUpToDate: string;
  updateNoReleases: string;
  updateFailed: string;

  // Wildcard textarea / chat
  promptPlaceholder: string;
  browseOptions: string;
  typePlaceholder: string;
  send: string;

  // Legacy keys kept for ChatDrawer compatibility
  backendUrl: string;
  backendUrlHint: string;
  chatModel: string;
  backendGguf: string;
  backendHf: string;
  model: string;
  maxTokens: string;
  temperature: string;
  enableThinking: string;
  noWorkflowSelected: string;
  welcomeTitle: string;
  welcomeBody: string;
  userInitial: string;
  assistantInitial: string;
  thinking: string;
  placeholder: string;
  addImage: string;
  output: string;
  thinkingStatus: string;
  errorPrefix: string;

  // Library & mode switcher (Phase 1)
  modeWorkflows: string;
  modeOutputs: string;
  expandToLibrary: string;
  librarySearchPlaceholder: string;
  libraryFavorites: string;
  libraryAllMedia: string;
  libraryWorkflowsFilter: string;
  libraryUnlinkedOutputs: string;
  librarySubfoldersFilter: string;
  libraryRootFolder: string;
  libraryDateFilter: string;
  libraryDateAll: string;
  libraryDateToday: string;
  libraryDate7d: string;
  libraryDate30d: string;
  librarySortNewest: string;
  librarySortOldest: string;
  librarySortLargest: string;
  librarySortName: string;
  librarySortFavorites: string;
  libraryReindex: string;
  libraryReindexing: string;
  libraryReindexDone: string;
  libraryClearFilters: string;
  libraryNoResults: string;
  libraryStorageUsage: string;
  librarySelectHint: string;
  libraryInspectorToggle: string;
  libraryFavoriteAdd: string;
  libraryFavoriteRemove: string;
  libraryBatchFavorite: string;
  libraryBatchUnfavorite: string;
  libraryDeleteFavoritesConfirm: string;
  libraryOpenFullscreen: string;

  // Library & Lightbox Phase 2
  libraryCollections: string;
  libraryNewCollection: string;
  libraryCollectionNamePlaceholder: string;
  libraryRenameCollection: string;
  libraryDeleteCollectionConfirm: string;
  libraryNoCollections: string;
  libraryAddToCollection: string;
  libraryRemoveFromCollection: string;
  libraryTags: string;
  libraryAddTag: string;
  libraryAddTagPlaceholder: string;
  libraryBatchAddTag: string;
  libraryNotes: string;
  libraryNotesPlaceholder: string;
  libraryNotesSaved: string;
  libraryLayoutGrid: string;
  libraryLayoutMasonry: string;
  libraryDensitySmall: string;
  libraryDensityMedium: string;
  libraryDensityLarge: string;
  libraryGroupByDate: string;
  libraryHoverPreview: string;
  libraryDateGroupToday: string;
  libraryDateGroupYesterday: string;
  libraryDateGroupThisWeek: string;
  libraryDateGroupThisMonth: string;
  lightboxZoomIn: string;
  lightboxZoomOut: string;
  lightboxZoomReset: string;
  lightboxPrevFrame: string;
  lightboxNextFrame: string;
  lightboxLoop: string;
  lightboxSpeed: string;

  // Batch curation panel
  libraryBatchEdit: string;
  libraryBatchTitle: string;
  libraryBatchSummary: string;
  libraryBatchTagsApplyAll: string;
  libraryBatchTagsRemoveAll: string;
  libraryBatchNotesCount: string;
  libraryBatchNotesAppend: string;
  libraryBatchNotesReplace: string;
  libraryBatchNotesClear: string;
  libraryBatchNotesClearConfirm: string;
  libraryBatchNotesReplaceWarn: string;
  libraryBatchApplyNotes: string;
  libraryBatchCreateAndAdd: string;
  libraryBatchApplied: string;

  // Date timeline & range search
  libraryDateCustom: string;
  libraryDateFrom: string;
  libraryDateTo: string;
  libraryTimelineCalendar: string;
  libraryTimelineAllDates: string;
  libraryTimelineNoDates: string;
  libraryTimelineFilterMonth: string;
  libraryTimelineModeDay: string;
  libraryTimelineModeRange: string;
  libraryTimelineRangeHint: string;
  libraryTimelinePrevMonth: string;
  libraryTimelineNextMonth: string;
  libraryGroupIsolate: string;
  libraryGroupSelect: string;
  libraryGroupDeselect: string;
  librarySearchDateHint: string;
}

export const translations: Record<Language, Translations> = {
  en: {
    appName: "ForgeHub",
    tagline: "ComfyUI workflow hub",
    language: "Language",

    execute: "Execute",
    outputsTitle: "Outputs",
    hideOutputs: "Hide outputs",
    showOutputs: "Show outputs",
    outputsHiddenNotice: "Output media hidden",
    filter_all: "All",
    filter_image: "Images",
    filter_video: "Videos",
    filter_audio: "Audio",
    promptAssist: "Prompt assist",
    settings: "Settings",
    library: "Library",
    jobsGenerating: "generating",
    jobsQueued: "queued / cold start",
    jobsDownloading: "downloading",
    jobsHistory: "Job history",
    jobsActive: "Active",
    jobsCancelAll: "Cancel all",
    jobsAll: "All",
    jobsSuccess: "Success",
    jobsError: "Failed",
    jobsCancelled: "Cancelled",
    jobsSearch: "Search prompt, model or error…",
    jobsEmpty: "No job submissions recorded yet.",
    importToForm: "Import to form",
    usePromptOnly: "Use prompt only",
    openFullHistory: "Open full job history",
    fileRemoved: "File removed",
    downloadSize: "Download",
    execTime: "Runtime",
    parametersLabel: "Parameters",
    missingInputsNotice: "Imported parameters, but some previous input files are no longer on disk: {0}",
    workflowMissingNotice: "Workflow '{0}' is no longer available in the catalog.",
    resetDefaults: "Reset defaults",
    resetDefaultsTitle: "Reset this workflow's parameters to defaults",
    stop: "Stop",
    loadingWorkflows: "Loading workflows…",
    outputsEmpty: "Generated media\nappears here",

    searchWorkflows: "Search workflows…",
    noWorkflows: "No workflows in this category.",
    favoritesOnly: "Only favorites",
    addFavorite: "Add to favorites",
    removeFavorite: "Remove from favorites",
    noFavoriteWorkflows: "No favorite workflows yet.",
    showAllWorkflows: "Show all workflows",
    workflowsSection: "Workflows",
    favoritesOnlyDefaultLabel: "Show only favorite workflows by default",
    favoritesOnlyDefaultHint: "Sets the initial state of the 'Only favorites' checkbox in the left sidebar when ForgeHub opens.",
    categories: { agent: "Agent", video: "Video", image: "Image", audio: "Audio", other: "Other" },

    secPrompt: "Prompt",
    secEnhancer: "Enhancer (QwenVL)",
    secGeneration: "Generation",
    secPost: "Post-processing",
    secParameters: "Parameters",
    enhancerBadge: "prompt goes through QwenVL-Mod",
    enhancerBadgeLlm: "prompt goes through Prompt Assist (LLM)",
    enhancerModeOff: "Off",
    enhancerModeQwenvl: "QwenVL (Worker)",
    enhancerModeLlm: "Prompt Assist (LLM)",
    enhancerModeLlmUnavailable: "Configure an LLM in Settings → Prompt Assist to enable",
    enhancerPreviewBtn: "Enhance",
    enhancerPreviewing: "Enhancing…",
    enhancerDefaultEngine: "Default enhancer engine",
    enhancerDefaultEngineHint: "Choose whether workflows with an Enhancer default to QwenVL on the worker or Prompt Assist (LLM).",
    enhancerSendImages: "Send reference images to LLM (Vision)",
    enhancerSendImagesHint: "Attach input images when enhancing I2V/Edit prompts; falls back to text-only if the model doesn't support vision.",
    history: "History",
    historyLoading: "Loading…",
    historyEmpty: "No prompts embedded in outputs yet",
    noPrompt: "(no prompt)",
    promptTrace: "Prompt trace",
    traceFills: "fills after generation",
    traceBody: "Wildcard-expanded and QwenVL prompts appear here.",
    uploadVideo: "Upload video",
    changeVideo: "Change",
    uploadAudio: "Upload audio",
    changeAudio: "Change",
    noParams: "No parameters declared in this workflow's .meta.json.",

    selectMultiple: "Select multiple",
    exitSelection: "Exit selection",
    selectAll: "Select all",
    deselectAll: "Deselect all",
    download: "Download",
    cancel: "Cancel",
    delete: "Delete",
    deleting: "Deleting…",
    useAsInput: "Use as input image",
    outputsEmptyLib: "Generated outputs will appear here.",
    previous: "Previous (←)",
    next: "Next (→)",
    capturing: "Capturing…",
    setCurrentFrame: "Set current frame",
    setLastFrame: "Set last frame as reference",
    useAsRef: "Use as reference",
    openViewer: "Open viewer",
    generationDetails: "Generation details",
    toggleDetails: "Toggle details (I)",
    copy: "Copy",
    copied: "Copied",
    promptApplied: "Prompt applied",
    noJobMetadata: "No generation history found for this file.",
    embeddedMetaBadge: "File metadata",
    inputsUsed: "Inputs used",
    jobOutputs: "Outputs from this job",
    openInHistory: "Open in history",
    removeFromHistory: "Remove from history",
    removeFromHistoryConfirm: "Remove this job record from history? The media file on disk will be kept.",
    promptLabel: "Prompt",
    expandedPromptLabel: "Expanded prompt",
    fileSizeLabel: "File size",
    createdAtLabel: "Created",
    galleryModeLabel: "Outputs gallery",
    galleryModeContinuous: "Continuous list",
    galleryModePaged: "Paged",
    galleryPageSize: "Items per page",
    loadMore: "Load more ({0} remaining)",
    loadingMore: "Loading…",
    pageOf: "Page {0} / {1}",
    prevPage: "Prev",
    nextPage: "Next",
    repeatCountTitle: "Number of repetitions (1–500)",
    batchLabel: "Batch",
    batchStopRemaining: "Stop pending",
    batchStopRemainingTitle: "Stop queuing remaining runs (running jobs will finish unless cancelled individually)",
    batchSettingsLabel: "Batch execution",
    batchConcurrencyLabel: "Max concurrent jobs",
    batchConfirmLabel: "Confirm batch from",
    batchConfirmHint: "0 = never ask",
    batchConfirmPrompt: "Queue {0} runs of \"{1}\"? (Pending runs can be stopped at any time.)",

    runpodServerless: "RunPod (Serverless / Pod)",
    apiKey: "API Key",
    apiKeySet: "(set — empty = keep)",
    getApiKey: "Get your API key →",
    endpointId: "Endpoint ID or Pod URL",
    detect: "Detect from account",
    detecting: "Detecting…",
    noEndpoints: "No endpoints found on this account",
    pickEndpoint: "— pick an endpoint —",
    chatLlm: "Chat (LLM)",
    service: "Service",
    openaiCompat: "OpenAI-compatible endpoint",
    selectModel: "— select a model —",
    customModel: "Custom (type manually)",
    saveKeyHint: "Save the API key below to list models.",
    runpodKeyHint: "Uses the RunPod API key above — billing is per-token on your RunPod account.",
    s3Section: "Output storage (S3)",
    s3Hint: "Needed to download large video outputs — they're offloaded to the endpoint's network volume. Create the credentials in the RunPod console.",
    s3AccessId: "S3 Access ID",
    s3AccessSecret: "S3 Access Secret",
    s3Volume: "Network volume ID",
    s3Datacenter: "Datacenter",
    s3Detect: "Detect from endpoint",
    s3Detecting: "Detecting…",
    s3AutoFilled: "Auto-filled from {0}",
    s3NoVolume: "No network volume attached to this endpoint",
    s3EndpointNotFound: "Endpoint not found in this RunPod account",
    save: "Save",
    saving: "Saving…",
    close: "Close",
    settingsGroupLocal: "ForgeHub (Local)",
    settingsGroupRemote: "Remote & Integrations",
    settingsTabLocal: "Visual & Interface",
    settingsTabStorage: "Storage & Data",
    settingsTabRunpod: "RunPod & S3",
    settingsTabLlm: "Prompt Assist (LLM)",
    settingsUnsavedChanges: "Unsaved remote/backend changes",
    settingsLocalAutoSaved: "Local preferences apply automatically",
    settingsStatusConfigured: "Configured",
    settingsStatusKeyMissing: "API key required",
    batchConfirmSection: "Batch safety confirmation",
    appUpdatesSection: "Application",
    runpodConcurrencySection: "Job concurrency & RunPod workers",
    runpodModeServerless: "Serverless",
    runpodModePod: "Pod (sequential queue)",
    runpodRemoteWorkersLabel: "Remote max workers",
    runpodRemoteWorkersBadge: "Max {0} worker(s)",
    runpodCheckEndpoint: "Refresh from RunPod",
    runpodMatchRemote: "Match RunPod ({0})",
    runpodSetToOne: "Set to 1",
    runpodPodConcurrencyHint: "Pods run ComfyUI sequentially (1 job at a time). Keeping local concurrency at 1 avoids long remote queue waits.",
    runpodAboveRemoteHint: "Local concurrency ({0}) exceeds the endpoint's current max workers ({1}). Extra jobs will wait in RunPod's queue unless you raise max workers below.",
    runpodHighConcurrencyHint: "High concurrency can spin up multiple GPU workers simultaneously and multiply cold-start/usage costs.",
    runpodRemoteScaleTitle: "Update Serverless max workers on RunPod",
    runpodRemoteScaleHint: "Directly updates workers.max on your RunPod Serverless endpoint (1–50). Affects all clients using this endpoint.",
    runpodSyncLocalCheckbox: "Also set ForgeHub local max concurrent jobs to this value",
    runpodApplyRemoteWorkers: "Apply to RunPod",
    runpodApplyingRemoteWorkers: "Updating…",
    runpodApplyRemoteConfirm: "Update RunPod Serverless endpoint '{0}' to allow up to {1} concurrent worker(s)? This changes your remote RunPod configuration and may increase GPU billing during batches.",
    runpodApplyRemoteDone: "RunPod Serverless endpoint updated to max {0} worker(s).",
    dataDirSection: "Data storage folder",
    dataDirActive: "Active folder",
    dataDirInputLabel: "Folder path",
    dataDirPlaceholder: "Leave empty or click Browse to select a folder",
    dataDirBrowse: "Browse…",
    dataDirApply: "Apply",
    dataDirApplying: "Applying…",
    dataDirResetDefault: "Reset to default",
    dataDirCopySettings: "Copy current settings if target folder has none",
    dataDirCopySettingsHint: "Existing settings.json in the target folder is never overwritten.",
    dataDirChangedNotice: "Data folder updated immediately.",
    dataDirSourceDefault: "Default",
    dataDirSourceCustom: "Custom",
    dataDirSourceCli: "CLI --data-dir",
    dataDirSourceEnv: "Environment",
    dataDirSourceFallback: "Fallback",
    dataDirCliHint: "This session started with --data-dir. Applying a new folder here updates the active session immediately and saves it as the configured default.",
    dataDirFallbackBanner: "Configured data folder '{0}' is unavailable — using fallback '{1}'.",
    dataDirFallbackReason: "Reason: {0}",
    dataDirOpenSettings: "Open settings",
    storageCleanupButton: "Clear generated data…",
    storageCleanupTitle: "Clear generated data and reset history",
    storageCleanupWarning: "Irreversible action: all generated media, uploaded inputs, thumbnails, prompt/job history, and saved form drafts in this folder will be permanently deleted and cannot be recovered.",
    storageCleanupBaseDir: "Base folder to be cleaned",
    storageCleanupLoading: "Calculating files and size…",
    storageCleanupOutputs: "Outputs (images, videos, audio)",
    storageCleanupUploads: "Uploaded input media",
    storageCleanupThumbs: "Thumbnails cache",
    storageCleanupDatabase: "Generation & prompt database (jobs.db)",
    storageCleanupDatabaseDetail: "{0} jobs, {1} batches",
    storageCleanupSettings: "Saved settings (settings.json — API tokens, S3, LLM)",
    storageCleanupTotal: "Total to delete permanently",
    storageCleanupPreservedHint: "Synced workflows and wildcards are preserved. Browser form drafts (localStorage) will also be cleared.",
    storageCleanupKeepSettings: "Keep API Token, S3, LLM and other settings",
    storageCleanupKeepSettingsHint: "Uncheck to also clear credentials and settings in settings.json.",
    storageCleanupActiveBlocked: "Cannot clean while jobs or batches are active. Wait for completion or cancel them first.",
    storageCleanupConfirmLabel: "Type YES (uppercase) to confirm permanent deletion:",
    storageCleanupConfirmPlaceholder: "YES",
    storageCleanupConfirmButton: "Delete permanently",
    storageCleanupRunning: "Deleting…",
    storageCleanupDone: "Cleaned {0} file(s) ({1}) and reset the generation database.",
    storageCleanupSkipped: "{0} file(s) could not be removed (possibly in use).",
    storageCleanupFilesCount: "{0} files",
    updateAvailable: "ForgeHub v{0} is available",
    updateDownload: "Download",
    updateDetails: "Changelog",
    updateCheck: "Check for updates",
    updateUpToDate: "v{0} — up to date",
    updateNoReleases: "v{0} — no published releases",
    updateFailed: "Update check failed",

    promptPlaceholder: "Prompt — type __ for wildcards (e.g. __pmp/act*__)",
    browseOptions: "Browse options",
    typePlaceholder: "Type…",
    send: "Send",

    backendUrl: "Backend URL",
    backendUrlHint: "Leave empty = same origin (backend-served GUI)",
    chatModel: "Chat model",
    backendGguf: "GGUF (local)",
    backendHf: "HF Transformers",
    model: "Model",
    maxTokens: "Max tokens",
    temperature: "Temperature",
    enableThinking: "Enable thinking",
    noWorkflowSelected: "No workflow selected",
    welcomeTitle: "Hello, I'm ForgeHub",
    welcomeBody: "Select a workflow and tell me what to do. I can tweak parameters and run it on ComfyUI.",
    userInitial: "U",
    assistantInitial: "Q",
    thinking: "Thinking",
    placeholder: "e.g. set steps to 25 and queue the workflow...",
    addImage: "Add image",
    output: "Output",
    thinkingStatus: "Qwen is thinking…",
    errorPrefix: "Error: {0}",

    modeWorkflows: "Workflows",
    modeOutputs: "Outputs",
    expandToLibrary: "Expand to Library",
    librarySearchPlaceholder: "Search prompts, metadata, parameters, workflows… (/)",
    libraryFavorites: "Favorites",
    libraryAllMedia: "All Media",
    libraryWorkflowsFilter: "Workflows",
    libraryUnlinkedOutputs: "External / Other",
    librarySubfoldersFilter: "Folders",
    libraryRootFolder: "Root",
    libraryDateFilter: "Period",
    libraryDateAll: "All",
    libraryDateToday: "Today",
    libraryDate7d: "7d",
    libraryDate30d: "30d",
    librarySortNewest: "Newest first",
    librarySortOldest: "Oldest first",
    librarySortLargest: "Largest size",
    librarySortName: "Name A–Z",
    librarySortFavorites: "Favorites first",
    libraryReindex: "Sync folder",
    libraryReindexing: "Syncing…",
    libraryReindexDone: "Synced ({0} files, +{1} new)",
    libraryClearFilters: "Clear filters",
    libraryNoResults: "No outputs match the current search or filters.",
    libraryStorageUsage: "{0} files · {1}",
    librarySelectHint: "Select an image, video, or audio item to inspect its prompt and generation metadata.",
    libraryInspectorToggle: "Toggle inspector",
    libraryFavoriteAdd: "Add to favorites (F)",
    libraryFavoriteRemove: "Remove from favorites (F)",
    libraryBatchFavorite: "Favorite",
    libraryBatchUnfavorite: "Unfavorite",
    libraryDeleteFavoritesConfirm: "Warning: {0} selected item(s) are marked as Favorites. Delete permanently?",
    libraryOpenFullscreen: "Open fullscreen",

    libraryCollections: "Collections",
    libraryNewCollection: "New collection",
    libraryCollectionNamePlaceholder: "Collection name…",
    libraryRenameCollection: "Rename collection",
    libraryDeleteCollectionConfirm: "Delete collection '{0}'? Media files on disk will not be deleted.",
    libraryNoCollections: "No collections yet",
    libraryAddToCollection: "Add to collection",
    libraryRemoveFromCollection: "Remove from collection",
    libraryTags: "Tags",
    libraryAddTag: "Add tag",
    libraryAddTagPlaceholder: "+ Add tag…",
    libraryBatchAddTag: "Tag",
    libraryNotes: "Notes",
    libraryNotesPlaceholder: "Add personal notes (searchable)…",
    libraryNotesSaved: "Saved",
    libraryLayoutGrid: "Uniform grid",
    libraryLayoutMasonry: "Masonry layout",
    libraryDensitySmall: "Compact",
    libraryDensityMedium: "Medium",
    libraryDensityLarge: "Large",
    libraryGroupByDate: "Group by date",
    libraryHoverPreview: "Hover video preview",
    libraryDateGroupToday: "Today",
    libraryDateGroupYesterday: "Yesterday",
    libraryDateGroupThisWeek: "This week",
    libraryDateGroupThisMonth: "Earlier this month",
    lightboxZoomIn: "Zoom in (+)",
    lightboxZoomOut: "Zoom out (-)",
    lightboxZoomReset: "Reset zoom (0)",
    lightboxPrevFrame: "Previous frame (,)",
    lightboxNextFrame: "Next frame (.)",
    lightboxLoop: "Loop (L)",
    lightboxSpeed: "Playback speed",

    libraryBatchEdit: "Batch edit",
    libraryBatchTitle: "Batch Edit ({0})",
    libraryBatchSummary: "{0} selected · {1} · {2} fav",
    libraryBatchTagsApplyAll: "Apply to all",
    libraryBatchTagsRemoveAll: "Remove from all",
    libraryBatchNotesCount: "{0}/{1} already have notes",
    libraryBatchNotesAppend: "Append",
    libraryBatchNotesReplace: "Replace",
    libraryBatchNotesClear: "Clear notes",
    libraryBatchNotesClearConfirm: "Clear personal notes from all {0} selected item(s)?",
    libraryBatchNotesReplaceWarn: "Replace mode will overwrite existing notes on {0} item(s).",
    libraryBatchApplyNotes: "Apply notes",
    libraryBatchCreateAndAdd: "New collection & add all…",
    libraryBatchApplied: "Applied",

    libraryDateCustom: "Custom",
    libraryDateFrom: "From",
    libraryDateTo: "To",
    libraryTimelineCalendar: "Calendar",
    libraryTimelineAllDates: "All dates",
    libraryTimelineNoDates: "No dated items",
    libraryTimelineFilterMonth: "Filter full month",
    libraryTimelineModeDay: "Day",
    libraryTimelineModeRange: "Range",
    libraryTimelineRangeHint: "Click start day, then end day",
    libraryTimelinePrevMonth: "Previous active month",
    libraryTimelineNextMonth: "Next active month",
    libraryGroupIsolate: "Filter this period",
    libraryGroupSelect: "Select group",
    libraryGroupDeselect: "Deselect group",
    librarySearchDateHint: "Supports date:YYYY-MM, date:YYYY-MM-DD, after:, before:",
  },

  it: {
    appName: "ForgeHub",
    tagline: "Hub per workflow ComfyUI",
    language: "Lingua",

    execute: "Genera",
    outputsTitle: "Output",
    hideOutputs: "Nascondi output",
    showOutputs: "Mostra output",
    outputsHiddenNotice: "Media output nascosti",
    filter_all: "Tutti",
    filter_image: "Immagini",
    filter_video: "Video",
    filter_audio: "Audio",
    promptAssist: "Assist prompt",
    settings: "Impostazioni",
    library: "Libreria",
    jobsGenerating: "in generazione",
    jobsQueued: "in coda / cold start",
    jobsDownloading: "download in corso",
    jobsHistory: "Cronologia job",
    jobsActive: "Attivi",
    jobsCancelAll: "Annulla tutti",
    jobsAll: "Tutti",
    jobsSuccess: "Completati",
    jobsError: "Falliti",
    jobsCancelled: "Annullati",
    jobsSearch: "Cerca prompt, modello o errore…",
    jobsEmpty: "Nessun job registrato.",
    importToForm: "Importa nel modulo",
    usePromptOnly: "Usa solo il prompt",
    openFullHistory: "Apri cronologia completa",
    fileRemoved: "File rimosso",
    downloadSize: "Download",
    execTime: "Durata",
    parametersLabel: "Parametri",
    missingInputsNotice: "Parametri importati, ma alcuni file di input non sono più su disco: {0}",
    workflowMissingNotice: "Il workflow '{0}' non è più disponibile nel catalogo.",
    resetDefaults: "Ripristina default",
    resetDefaultsTitle: "Ripristina i parametri predefiniti di questo workflow",
    stop: "Stop",
    loadingWorkflows: "Caricamento workflow…",
    outputsEmpty: "I media generati\nappaiono qui",

    searchWorkflows: "Cerca workflow…",
    noWorkflows: "Nessun workflow in questa categoria.",
    favoritesOnly: "Solo preferiti",
    addFavorite: "Aggiungi ai preferiti",
    removeFavorite: "Rimuovi dai preferiti",
    noFavoriteWorkflows: "Nessun workflow preferito.",
    showAllWorkflows: "Mostra tutti i workflow",
    workflowsSection: "Workflow",
    favoritesOnlyDefaultLabel: "Mostra solo i workflow preferiti per impostazione predefinita",
    favoritesOnlyDefaultHint: "Imposta lo stato iniziale della casella 'Solo preferiti' nella barra laterale all'avvio di ForgeHub.",
    categories: { agent: "Agent", video: "Video", image: "Immagine", audio: "Audio", other: "Altro" },

    secPrompt: "Prompt",
    secEnhancer: "Enhancer (QwenVL)",
    secGeneration: "Generazione",
    secPost: "Post-processing",
    secParameters: "Parametri",
    enhancerBadge: "il prompt passa da QwenVL-Mod",
    enhancerBadgeLlm: "il prompt passa da Assist prompt (LLM)",
    enhancerModeOff: "Off",
    enhancerModeQwenvl: "QwenVL (Worker)",
    enhancerModeLlm: "Assist prompt (LLM)",
    enhancerModeLlmUnavailable: "Configura un LLM in Impostazioni → Assist prompt per attivarlo",
    enhancerPreviewBtn: "Migliora",
    enhancerPreviewing: "Miglioramento…",
    enhancerDefaultEngine: "Motore enhancer predefinito",
    enhancerDefaultEngineHint: "Scegli se i workflow con Enhancer usano di default QwenVL sul worker oppure Assist prompt (LLM).",
    enhancerSendImages: "Invia immagini di riferimento all'LLM (Vision)",
    enhancerSendImagesHint: "Allega le immagini di input per migliorare prompt I2V/Edit; usa solo testo se il modello non supporta vision.",
    history: "Cronologia",
    historyLoading: "Caricamento…",
    historyEmpty: "Nessun prompt salvato negli output",
    noPrompt: "(nessun prompt)",
    promptTrace: "Traccia prompt",
    traceFills: "si popola a fine generazione",
    traceBody: "Qui compaiono il prompt espanso (wildcard) e quello finale QwenVL.",
    uploadVideo: "Carica video",
    changeVideo: "Cambia",
    uploadAudio: "Carica audio",
    changeAudio: "Cambia",
    noParams: "Nessun parametro dichiarato nel .meta.json di questo workflow.",

    selectMultiple: "Selezione multipla",
    exitSelection: "Esci dalla selezione",
    selectAll: "Seleziona tutto",
    deselectAll: "Deseleziona tutto",
    download: "Scarica",
    cancel: "Annulla",
    delete: "Elimina",
    deleting: "Eliminazione…",
    useAsInput: "Usa come immagine di input",
    outputsEmptyLib: "Gli output generati appariranno qui.",
    previous: "Precedente (←)",
    next: "Successivo (→)",
    capturing: "Cattura…",
    setCurrentFrame: "Usa frame corrente",
    setLastFrame: "Usa ultimo frame come riferimento",
    useAsRef: "Usa come riferimento",
    openViewer: "Apri visualizzatore",
    generationDetails: "Dettagli generazione",
    toggleDetails: "Mostra/nascondi dettagli (I)",
    copy: "Copia",
    copied: "Copiato",
    promptApplied: "Prompt applicato",
    noJobMetadata: "Nessuna cronologia trovata per questo file.",
    embeddedMetaBadge: "Metadati file",
    inputsUsed: "Input utilizzati",
    jobOutputs: "Output di questo job",
    openInHistory: "Apri in cronologia",
    removeFromHistory: "Rimuovi dalla cronologia",
    removeFromHistoryConfirm: "Rimuovere questo job dalla cronologia? Il file su disco verrà mantenuto.",
    promptLabel: "Prompt",
    expandedPromptLabel: "Prompt espanso",
    fileSizeLabel: "Dimensione file",
    createdAtLabel: "Creato",
    galleryModeLabel: "Galleria output",
    galleryModeContinuous: "Lista continua",
    galleryModePaged: "Paginata",
    galleryPageSize: "Elementi per pagina",
    loadMore: "Carica altri ({0} rimanenti)",
    loadingMore: "Caricamento…",
    pageOf: "Pagina {0} / {1}",
    prevPage: "Prec",
    nextPage: "Succ",
    repeatCountTitle: "Numero di ripetizioni (1–500)",
    batchLabel: "Lotto",
    batchStopRemaining: "Ferma in attesa",
    batchStopRemainingTitle: "Interrompe le esecuzioni rimanenti (i job già in corso proseguono salvo annullamento individuale)",
    batchSettingsLabel: "Esecuzione in lotto",
    batchConcurrencyLabel: "Job concorrenti max",
    batchConfirmLabel: "Conferma lotto da",
    batchConfirmHint: "0 = non chiedere",
    batchConfirmPrompt: "Avviare {0} esecuzioni di \"{1}\"? (Le rimanenti possono essere fermate in qualsiasi momento.)",

    runpodServerless: "RunPod (Serverless / Pod)",
    apiKey: "API Key",
    apiKeySet: "(impostata — vuoto = mantieni)",
    getApiKey: "Ottieni la tua API key →",
    endpointId: "Endpoint ID o URL del Pod",
    detect: "Rileva dall'account",
    detecting: "Rilevamento…",
    noEndpoints: "Nessun endpoint trovato su questo account",
    pickEndpoint: "— scegli un endpoint —",
    chatLlm: "Chat (LLM)",
    service: "Servizio",
    openaiCompat: "Endpoint OpenAI-compatible",
    selectModel: "— scegli un modello —",
    customModel: "Custom (scrivi a mano)",
    saveKeyHint: "Salva la API key qui sotto per elencare i modelli.",
    runpodKeyHint: "Usa la API key RunPod qui sopra — il billing è per-token sul tuo account RunPod.",
    s3Section: "Storage output (S3)",
    s3Hint: "Serve per scaricare i video grandi — vengono caricati sul network volume dell'endpoint. Le credenziali si creano nella console RunPod.",
    s3AccessId: "S3 Access ID",
    s3AccessSecret: "S3 Access Secret",
    s3Volume: "Network volume ID",
    s3Datacenter: "Datacenter",
    s3Detect: "Rileva dall'endpoint",
    s3Detecting: "Rilevamento…",
    s3AutoFilled: "Compilato automaticamente da {0}",
    s3NoVolume: "Nessun network volume collegato a questo endpoint",
    s3EndpointNotFound: "Endpoint non trovato in questo account RunPod",
    save: "Salva",
    saving: "Salvataggio…",
    close: "Chiudi",
    settingsGroupLocal: "ForgeHub (Locale)",
    settingsGroupRemote: "Remoto e Integrazioni",
    settingsTabLocal: "Aspetto e Interfaccia",
    settingsTabStorage: "Archiviazione e Dati",
    settingsTabRunpod: "RunPod e S3",
    settingsTabLlm: "Assistente Prompt (LLM)",
    settingsUnsavedChanges: "Modifiche remote/backend non salvate",
    settingsLocalAutoSaved: "Le preferenze locali si applicano subito",
    settingsStatusConfigured: "Configurato",
    settingsStatusKeyMissing: "API key richiesta",
    batchConfirmSection: "Conferma sicurezza lotti",
    appUpdatesSection: "Applicazione",
    runpodConcurrencySection: "Concorrenza job e worker RunPod",
    runpodModeServerless: "Serverless",
    runpodModePod: "Pod (coda sequenziale)",
    runpodRemoteWorkersLabel: "Max worker remoti",
    runpodRemoteWorkersBadge: "Max {0} worker",
    runpodCheckEndpoint: "Aggiorna da RunPod",
    runpodMatchRemote: "Allinea a RunPod ({0})",
    runpodSetToOne: "Imposta a 1",
    runpodPodConcurrencyHint: "I Pod eseguono ComfyUI in sequenza (1 job alla volta). Tenere la concorrenza locale a 1 evita lunghe attese in coda.",
    runpodAboveRemoteHint: "La concorrenza locale ({0}) supera il limite attuale dei worker ({1}). I job extra attenderanno in coda su RunPod finché non aumenti i worker sotto.",
    runpodHighConcurrencyHint: "Una concorrenza elevata può avviare più worker GPU contemporaneamente, aumentando i costi di cold-start e utilizzo.",
    runpodRemoteScaleTitle: "Aggiorna max worker Serverless su RunPod",
    runpodRemoteScaleHint: "Aggiorna direttamente workers.max sull'endpoint Serverless RunPod (1–50). Influisce su tutti i client collegati.",
    runpodSyncLocalCheckbox: "Imposta anche i job concorrenti locali di ForgeHub su questo valore",
    runpodApplyRemoteWorkers: "Applica su RunPod",
    runpodApplyingRemoteWorkers: "Aggiornamento…",
    runpodApplyRemoteConfirm: "Aggiornare l'endpoint RunPod Serverless '{0}' fino a {1} worker concorrenti? Modifica la configurazione remota su RunPod e può aumentare i costi GPU nei lotti.",
    runpodApplyRemoteDone: "Endpoint RunPod Serverless aggiornato a max {0} worker.",
    dataDirSection: "Cartella archiviazione dati",
    dataDirActive: "Cartella attiva",
    dataDirInputLabel: "Percorso cartella",
    dataDirPlaceholder: "Lascia vuoto o clicca Sfoglia per scegliere una cartella",
    dataDirBrowse: "Sfoglia…",
    dataDirApply: "Applica",
    dataDirApplying: "Applicazione…",
    dataDirResetDefault: "Ripristina predefinita",
    dataDirCopySettings: "Copia le impostazioni attuali se la cartella di destinazione è vuota",
    dataDirCopySettingsHint: "Un settings.json già presente nella destinazione non viene mai sovrascritto.",
    dataDirChangedNotice: "Cartella dati aggiornata immediatamente.",
    dataDirSourceDefault: "Predefinita",
    dataDirSourceCustom: "Personalizzata",
    dataDirSourceCli: "CLI --data-dir",
    dataDirSourceEnv: "Ambiente",
    dataDirSourceFallback: "Fallback",
    dataDirCliHint: "Sessione avviata con --data-dir. Applicando una nuova cartella qui si aggiorna subito la sessione e si salva nella configurazione.",
    dataDirFallbackBanner: "La cartella dati configurata '{0}' non è disponibile — fallback attivo su '{1}'.",
    dataDirFallbackReason: "Motivo: {0}",
    dataDirOpenSettings: "Apri impostazioni",
    storageCleanupButton: "Pulisci dati generati…",
    storageCleanupTitle: "Pulisci dati generati e azzera cronologia",
    storageCleanupWarning: "Azione irreversibile: tutti i media generati, gli input caricati, le miniature, la cronologia di job e prompt e le bozze salvate in questa cartella verranno eliminati definitivamente senza possibilità di recupero.",
    storageCleanupBaseDir: "Cartella base interessata",
    storageCleanupLoading: "Calcolo file e dimensioni…",
    storageCleanupOutputs: "Output (immagini, video, audio)",
    storageCleanupUploads: "Media di input caricati",
    storageCleanupThumbs: "Cache miniature",
    storageCleanupDatabase: "Database generazioni e prompt (jobs.db)",
    storageCleanupDatabaseDetail: "{0} job, {1} lotti",
    storageCleanupSettings: "Impostazioni salvate (settings.json — token API, S3, LLM)",
    storageCleanupTotal: "Totale da eliminare definitivamente",
    storageCleanupPreservedHint: "Workflow e wildcard sincronizzati vengono mantenuti. Anche le bozze del modulo nel browser (localStorage) saranno azzerate.",
    storageCleanupKeepSettings: "Mantieni API Token, S3, LLM e altre impostazioni",
    storageCleanupKeepSettingsHint: "Deseleziona per azzerare anche credenziali e impostazioni in settings.json.",
    storageCleanupActiveBlocked: "Impossibile pulire mentre ci sono job o lotti attivi. Attendi il completamento o annullali.",
    storageCleanupConfirmLabel: "Scrivi YES (maiuscolo) per confermare l'eliminazione definitiva:",
    storageCleanupConfirmPlaceholder: "YES",
    storageCleanupConfirmButton: "Elimina definitivamente",
    storageCleanupRunning: "Eliminazione…",
    storageCleanupDone: "Eliminati {0} file ({1}) e database generazioni azzerato.",
    storageCleanupSkipped: "Impossibile rimuovere {0} file (forse in uso).",
    storageCleanupFilesCount: "{0} file",
    updateAvailable: "ForgeHub v{0} disponibile",
    updateDownload: "Scarica",
    updateDetails: "Novità",
    updateCheck: "Controlla aggiornamenti",
    updateUpToDate: "v{0} — aggiornato",
    updateNoReleases: "v{0} — nessuna release pubblicata",
    updateFailed: "Controllo aggiornamenti fallito",

    promptPlaceholder: "Prompt — scrivi __ per le wildcard (es. __pmp/act*__)",
    browseOptions: "Sfoglia opzioni",
    typePlaceholder: "Scrivi…",
    send: "Invia",

    backendUrl: "URL backend",
    backendUrlHint: "Lascia vuoto = stessa origine (GUI servita dal backend)",
    chatModel: "Modello chat",
    backendGguf: "GGUF (locale)",
    backendHf: "HF Transformers",
    model: "Modello",
    maxTokens: "Max tokens",
    temperature: "Temperature",
    enableThinking: "Abilita thinking",
    noWorkflowSelected: "Nessun workflow selezionato",
    welcomeTitle: "Ciao, sono ForgeHub",
    welcomeBody: "Seleziona un workflow e scrivimi in italiano. Posso modificare parametri e avviare l'esecuzione su ComfyUI.",
    userInitial: "U",
    assistantInitial: "Q",
    thinking: "Pensiero",
    placeholder: "Es: imposta 25 step e avvia il workflow...",
    addImage: "Aggiungi immagine",
    output: "Output",
    thinkingStatus: "Qwen sta pensando…",
    errorPrefix: "Errore: {0}",

    modeWorkflows: "Workflow",
    modeOutputs: "Output",
    expandToLibrary: "Espandi in Libreria",
    librarySearchPlaceholder: "Cerca prompt, metadati, parametri, workflow… (/)",
    libraryFavorites: "Preferiti",
    libraryAllMedia: "Tutti i media",
    libraryWorkflowsFilter: "Workflow",
    libraryUnlinkedOutputs: "Esterni / Altro",
    librarySubfoldersFilter: "Cartelle",
    libraryRootFolder: "Principale",
    libraryDateFilter: "Periodo",
    libraryDateAll: "Tutti",
    libraryDateToday: "Oggi",
    libraryDate7d: "7g",
    libraryDate30d: "30g",
    librarySortNewest: "Più recenti",
    librarySortOldest: "Meno recenti",
    librarySortLargest: "Più grandi",
    librarySortName: "Nome A–Z",
    librarySortFavorites: "Preferiti prima",
    libraryReindex: "Sincronizza cartella",
    libraryReindexing: "Sincronizzazione…",
    libraryReindexDone: "Sincronizzato ({0} file, +{1} nuovi)",
    libraryClearFilters: "Cancella filtri",
    libraryNoResults: "Nessun output corrisponde alla ricerca o ai filtri.",
    libraryStorageUsage: "{0} file · {1}",
    librarySelectHint: "Seleziona un'immagine, un video o un audio per vedere prompt e metadati.",
    libraryInspectorToggle: "Mostra/nascondi dettagli",
    libraryFavoriteAdd: "Aggiungi ai preferiti (F)",
    libraryFavoriteRemove: "Rimuovi dai preferiti (F)",
    libraryBatchFavorite: "Preferito",
    libraryBatchUnfavorite: "Togli preferito",
    libraryDeleteFavoritesConfirm: "Attenzione: {0} elementi selezionati sono tra i Preferiti. Eliminare definitivamente?",
    libraryOpenFullscreen: "Apri a schermo intero",

    libraryCollections: "Collezioni",
    libraryNewCollection: "Nuova collezione",
    libraryCollectionNamePlaceholder: "Nome collezione…",
    libraryRenameCollection: "Rinomina collezione",
    libraryDeleteCollectionConfirm: "Eliminare la collezione '{0}'? I file su disco non verranno eliminati.",
    libraryNoCollections: "Nessuna collezione",
    libraryAddToCollection: "Aggiungi a collezione",
    libraryRemoveFromCollection: "Rimuovi dalla collezione",
    libraryTags: "Tag",
    libraryAddTag: "Aggiungi tag",
    libraryAddTagPlaceholder: "+ Aggiungi tag…",
    libraryBatchAddTag: "Tag",
    libraryNotes: "Note",
    libraryNotesPlaceholder: "Aggiungi note personali (ricercabili)…",
    libraryNotesSaved: "Salvato",
    libraryLayoutGrid: "Griglia uniforme",
    libraryLayoutMasonry: "Layout Masonry",
    libraryDensitySmall: "Compatto",
    libraryDensityMedium: "Medio",
    libraryDensityLarge: "Grande",
    libraryGroupByDate: "Raggruppa per data",
    libraryHoverPreview: "Anteprima video al passaggio",
    libraryDateGroupToday: "Oggi",
    libraryDateGroupYesterday: "Ieri",
    libraryDateGroupThisWeek: "Questa settimana",
    libraryDateGroupThisMonth: "Questo mese",
    lightboxZoomIn: "Ingrandisci (+)",
    lightboxZoomOut: "Riduci (-)",
    lightboxZoomReset: "Ripristina zoom (0)",
    lightboxPrevFrame: "Fotogramma precedente (,)",
    lightboxNextFrame: "Fotogramma successivo (.)",
    lightboxLoop: "Ripeti (L)",
    lightboxSpeed: "Velocità",

    libraryBatchEdit: "Modifica in blocco",
    libraryBatchTitle: "Modifica in blocco ({0})",
    libraryBatchSummary: "{0} selezionati · {1} · {2} pref.",
    libraryBatchTagsApplyAll: "Applica a tutti",
    libraryBatchTagsRemoveAll: "Rimuovi da tutti",
    libraryBatchNotesCount: "{0}/{1} hanno già note",
    libraryBatchNotesAppend: "Aggiungi",
    libraryBatchNotesReplace: "Sostituisci",
    libraryBatchNotesClear: "Cancella note",
    libraryBatchNotesClearConfirm: "Cancellare le note personali da tutti i {0} elementi selezionati?",
    libraryBatchNotesReplaceWarn: "La modalità Sostituisci sovrascriverà le note esistenti su {0} elementi.",
    libraryBatchApplyNotes: "Applica note",
    libraryBatchCreateAndAdd: "Nuova collezione e aggiungi…",
    libraryBatchApplied: "Applicato",

    libraryDateCustom: "Personalizzato",
    libraryDateFrom: "Da",
    libraryDateTo: "A",
    libraryTimelineCalendar: "Calendario",
    libraryTimelineAllDates: "Tutte le date",
    libraryTimelineNoDates: "Nessun elemento con data",
    libraryTimelineFilterMonth: "Filtra intero mese",
    libraryTimelineModeDay: "Giorno",
    libraryTimelineModeRange: "Intervallo",
    libraryTimelineRangeHint: "Clicca giorno iniziale, poi finale",
    libraryTimelinePrevMonth: "Mese attivo precedente",
    libraryTimelineNextMonth: "Mese attivo successivo",
    libraryGroupIsolate: "Filtra questo periodo",
    libraryGroupSelect: "Seleziona gruppo",
    libraryGroupDeselect: "Deseleziona gruppo",
    librarySearchDateHint: "Supporta date:AAAA-MM, date:AAAA-MM-GG, after:, before:",
  },

  es: {
    appName: "ForgeHub",
    tagline: "Hub de workflows ComfyUI",
    language: "Idioma",

    execute: "Generar",
    outputsTitle: "Salidas",
    hideOutputs: "Ocultar salidas",
    showOutputs: "Mostrar salidas",
    outputsHiddenNotice: "Medios de salida ocultos",
    filter_all: "Todo",
    filter_image: "Imágenes",
    filter_video: "Vídeos",
    filter_audio: "Audio",
    promptAssist: "Asistente de prompt",
    settings: "Ajustes",
    library: "Biblioteca",
    jobsGenerating: "generando",
    jobsQueued: "en cola / cold start",
    jobsDownloading: "descargando",
    jobsHistory: "Historial de trabajos",
    jobsActive: "Activos",
    jobsCancelAll: "Cancelar todos",
    jobsAll: "Todos",
    jobsSuccess: "Éxito",
    jobsError: "Error",
    jobsCancelled: "Cancelados",
    jobsSearch: "Buscar prompt, modelo o error…",
    jobsEmpty: "Aún no hay trabajos registrados.",
    importToForm: "Importar al formulario",
    usePromptOnly: "Usar solo el prompt",
    openFullHistory: "Abrir historial completo",
    fileRemoved: "Archivo eliminado",
    downloadSize: "Descarga",
    execTime: "Duración",
    parametersLabel: "Parámetros",
    missingInputsNotice: "Parámetros importados, pero algunos archivos de entrada ya no están en disco: {0}",
    workflowMissingNotice: "El workflow '{0}' ya no está disponible en el catálogo.",
    resetDefaults: "Restablecer valores",
    resetDefaultsTitle: "Restablecer los parámetros predeterminados de este workflow",
    stop: "Detener",
    loadingWorkflows: "Cargando workflows…",
    outputsEmpty: "Los medios generados\naparecen aquí",

    searchWorkflows: "Buscar workflows…",
    noWorkflows: "No hay workflows en esta categoría.",
    favoritesOnly: "Solo favoritos",
    addFavorite: "Añadir a favoritos",
    removeFavorite: "Quitar de favoritos",
    noFavoriteWorkflows: "Aún no hay workflows favoritos.",
    showAllWorkflows: "Mostrar todos los workflows",
    workflowsSection: "Workflows",
    favoritesOnlyDefaultLabel: "Mostrar solo workflows favoritos por defecto",
    favoritesOnlyDefaultHint: "Define el estado inicial de la casilla 'Solo favoritos' en el panel izquierdo al abrir ForgeHub.",
    categories: { agent: "Agente", video: "Vídeo", image: "Imagen", audio: "Audio", other: "Otro" },

    secPrompt: "Prompt",
    secEnhancer: "Enhancer (QwenVL)",
    secGeneration: "Generación",
    secPost: "Post-procesado",
    secParameters: "Parámetros",
    enhancerBadge: "el prompt pasa por QwenVL-Mod",
    enhancerBadgeLlm: "el prompt pasa por Asistente de prompt (LLM)",
    enhancerModeOff: "Off",
    enhancerModeQwenvl: "QwenVL (Worker)",
    enhancerModeLlm: "Asistente de prompt (LLM)",
    enhancerModeLlmUnavailable: "Configura un LLM en Ajustes → Asistente de prompt para activarlo",
    enhancerPreviewBtn: "Mejorar",
    enhancerPreviewing: "Mejorando…",
    enhancerDefaultEngine: "Motor enhancer predeterminado",
    enhancerDefaultEngineHint: "Elige si los workflows con Enhancer usan por defecto QwenVL en el worker o Asistente de prompt (LLM).",
    enhancerSendImages: "Enviar imágenes de referencia al LLM (Visión)",
    enhancerSendImagesHint: "Adjunta imágenes de entrada al mejorar prompts I2V/Edit; usa solo texto si el modelo no soporta visión.",
    history: "Historial",
    historyLoading: "Cargando…",
    historyEmpty: "No hay prompts guardados en las salidas",
    noPrompt: "(sin prompt)",
    promptTrace: "Traza del prompt",
    traceFills: "se rellena al terminar",
    traceBody: "Aquí aparecen el prompt expandido (wildcards) y el final de QwenVL.",
    uploadVideo: "Subir vídeo",
    changeVideo: "Cambiar",
    uploadAudio: "Subir audio",
    changeAudio: "Cambiar",
    noParams: "No hay parámetros declarados en el .meta.json de este workflow.",

    selectMultiple: "Selección múltiple",
    exitSelection: "Salir de la selección",
    selectAll: "Seleccionar todo",
    deselectAll: "Deseleccionar todo",
    download: "Descargar",
    cancel: "Cancelar",
    delete: "Eliminar",
    deleting: "Eliminando…",
    useAsInput: "Usar como imagen de entrada",
    outputsEmptyLib: "Las salidas generadas aparecerán aquí.",
    previous: "Anterior (←)",
    next: "Siguiente (→)",
    capturing: "Capturando…",
    setCurrentFrame: "Usar fotograma actual",
    setLastFrame: "Usar último fotograma como referencia",
    useAsRef: "Usar como referencia",
    openViewer: "Abrir visor",
    generationDetails: "Detalles de generación",
    toggleDetails: "Mostrar/ocultar detalles (I)",
    copy: "Copiar",
    copied: "Copiado",
    promptApplied: "Prompt aplicado",
    noJobMetadata: "No se encontró historial para este archivo.",
    embeddedMetaBadge: "Metadatos del archivo",
    inputsUsed: "Entradas usadas",
    jobOutputs: "Salidas de este trabajo",
    openInHistory: "Abrir en historial",
    removeFromHistory: "Quitar del historial",
    removeFromHistoryConfirm: "¿Quitar este registro del historial? El archivo en disco se conservará.",
    promptLabel: "Prompt",
    expandedPromptLabel: "Prompt expandido",
    fileSizeLabel: "Tamaño de archivo",
    createdAtLabel: "Creado",
    galleryModeLabel: "Galería de salidas",
    galleryModeContinuous: "Lista continua",
    galleryModePaged: "Paginada",
    galleryPageSize: "Elementos por página",
    loadMore: "Cargar más ({0} restantes)",
    loadingMore: "Cargando…",
    pageOf: "Página {0} / {1}",
    prevPage: "Ant",
    nextPage: "Sig",
    repeatCountTitle: "Número de repeticiones (1–500)",
    batchLabel: "Lote",
    batchStopRemaining: "Detener pendientes",
    batchStopRemainingTitle: "Detiene las ejecuciones pendientes (los trabajos en curso terminarán salvo que se cancelen individualmente)",
    batchSettingsLabel: "Ejecución por lotes",
    batchConcurrencyLabel: "Trabajos concurrentes máx.",
    batchConfirmLabel: "Confirmar lote desde",
    batchConfirmHint: "0 = no preguntar",
    batchConfirmPrompt: "¿Enviar {0} ejecuciones de \"{1}\"? (Las pendientes se pueden detener en cualquier momento.)",

    runpodServerless: "RunPod (Serverless / Pod)",
    apiKey: "API Key",
    apiKeySet: "(guardada — vacío = mantener)",
    getApiKey: "Obtén tu API key →",
    endpointId: "Endpoint ID o URL del Pod",
    detect: "Detectar desde la cuenta",
    detecting: "Detectando…",
    noEndpoints: "No se encontraron endpoints en esta cuenta",
    pickEndpoint: "— elige un endpoint —",
    chatLlm: "Chat (LLM)",
    service: "Servicio",
    openaiCompat: "Endpoint compatible con OpenAI",
    selectModel: "— elige un modelo —",
    customModel: "Personalizado (escríbelo)",
    saveKeyHint: "Guarda la API key abajo para listar los modelos.",
    runpodKeyHint: "Usa la API key de RunPod de arriba — el cobro es por token en tu cuenta RunPod.",
    s3Section: "Almacenamiento de salida (S3)",
    s3Hint: "Necesario para descargar salidas de video grandes — se suben al network volume del endpoint. Crea las credenciales en la consola de RunPod.",
    s3AccessId: "S3 Access ID",
    s3AccessSecret: "S3 Access Secret",
    s3Volume: "Network volume ID",
    s3Datacenter: "Datacenter",
    s3Detect: "Detectar desde el endpoint",
    s3Detecting: "Detectando…",
    s3AutoFilled: "Autocompletado desde {0}",
    s3NoVolume: "No hay ningún network volume adjunto a este endpoint",
    s3EndpointNotFound: "Endpoint no encontrado en esta cuenta de RunPod",
    save: "Guardar",
    saving: "Guardando…",
    close: "Cerrar",
    settingsGroupLocal: "ForgeHub (Local)",
    settingsGroupRemote: "Remoto e Integraciones",
    settingsTabLocal: "Visual e Interfaz",
    settingsTabStorage: "Almacenamiento y Datos",
    settingsTabRunpod: "RunPod y S3",
    settingsTabLlm: "Asistente Prompt (LLM)",
    settingsUnsavedChanges: "Cambios remotos/backend sin guardar",
    settingsLocalAutoSaved: "Las preferencias locales se aplican al instante",
    settingsStatusConfigured: "Configurado",
    settingsStatusKeyMissing: "API key requerida",
    batchConfirmSection: "Confirmación de seguridad de lotes",
    appUpdatesSection: "Aplicación",
    runpodConcurrencySection: "Concurrencia de trabajos y workers RunPod",
    runpodModeServerless: "Serverless",
    runpodModePod: "Pod (cola secuencial)",
    runpodRemoteWorkersLabel: "Máx. workers remotos",
    runpodRemoteWorkersBadge: "Máx. {0} worker(s)",
    runpodCheckEndpoint: "Actualizar desde RunPod",
    runpodMatchRemote: "Igualar a RunPod ({0})",
    runpodSetToOne: "Poner en 1",
    runpodPodConcurrencyHint: "Los Pods ejecutan ComfyUI secuencialmente (1 trabajo a la vez). Mantener la concurrencia local en 1 evita largas esperas en cola.",
    runpodAboveRemoteHint: "La concurrencia local ({0}) supera el límite actual de workers ({1}). Los trabajos extra esperarán en la cola de RunPod salvo que aumentes el máximo abajo.",
    runpodHighConcurrencyHint: "Una concurrencia alta puede iniciar varios workers GPU a la vez y multiplicar los costos de arranque y uso.",
    runpodRemoteScaleTitle: "Actualizar máx. workers Serverless en RunPod",
    runpodRemoteScaleHint: "Actualiza directamente workers.max en tu endpoint Serverless de RunPod (1–50). Afecta a todos los clientes de este endpoint.",
    runpodSyncLocalCheckbox: "También ajustar los trabajos concurrentes locales de ForgeHub a este valor",
    runpodApplyRemoteWorkers: "Aplicar en RunPod",
    runpodApplyingRemoteWorkers: "Actualizando…",
    runpodApplyRemoteConfirm: "¿Actualizar el endpoint RunPod Serverless '{0}' para permitir hasta {1} worker(s) concurrentes? Esto modifica tu configuración remota en RunPod y puede aumentar el costo de GPU en lotes.",
    runpodApplyRemoteDone: "Endpoint RunPod Serverless actualizado a máx. {0} worker(s).",
    dataDirSection: "Carpeta de almacenamiento de datos",
    dataDirActive: "Carpeta activa",
    dataDirInputLabel: "Ruta de la carpeta",
    dataDirPlaceholder: "Deja vacío o pulsa Examinar para elegir una carpeta",
    dataDirBrowse: "Examinar…",
    dataDirApply: "Aplicar",
    dataDirApplying: "Aplicando…",
    dataDirResetDefault: "Restablecer predeterminada",
    dataDirCopySettings: "Copiar ajustes actuales si la carpeta destino no tiene ninguno",
    dataDirCopySettingsHint: "Si ya existe settings.json en el destino, nunca se sobrescribe.",
    dataDirChangedNotice: "Carpeta de datos actualizada de inmediato.",
    dataDirSourceDefault: "Predeterminada",
    dataDirSourceCustom: "Personalizada",
    dataDirSourceCli: "CLI --data-dir",
    dataDirSourceEnv: "Entorno",
    dataDirSourceFallback: "Fallback",
    dataDirCliHint: "Esta sesión inició con --data-dir. Aplicar una carpeta aquí actualiza la sesión al instante y la guarda en la configuración.",
    dataDirFallbackBanner: "La carpeta de datos configurada '{0}' no está disponible — usando fallback '{1}'.",
    dataDirFallbackReason: "Motivo: {0}",
    dataDirOpenSettings: "Abrir ajustes",
    storageCleanupButton: "Limpiar datos generados…",
    storageCleanupTitle: "Limpiar datos generados y reiniciar historial",
    storageCleanupWarning: "Acción irreversible: todos los medios generados, entradas subidas, miniaturas, historial de trabajos/prompts y borradores guardados en esta carpeta se eliminarán de forma definitiva y no se podrán recuperar.",
    storageCleanupBaseDir: "Carpeta base a limpiar",
    storageCleanupLoading: "Calculando archivos y tamaño…",
    storageCleanupOutputs: "Salidas (imágenes, vídeos, audio)",
    storageCleanupUploads: "Archivos de entrada subidos",
    storageCleanupThumbs: "Caché de miniaturas",
    storageCleanupDatabase: "Base de generaciones y prompts (jobs.db)",
    storageCleanupDatabaseDetail: "{0} trabajos, {1} lotes",
    storageCleanupSettings: "Ajustes guardados (settings.json — tokens API, S3, LLM)",
    storageCleanupTotal: "Total a eliminar definitivamente",
    storageCleanupPreservedHint: "Los workflows y wildcards sincronizados se conservan. También se limpiarán los borradores del formulario en el navegador (localStorage).",
    storageCleanupKeepSettings: "Mantener API Token, S3, LLM y demás ajustes",
    storageCleanupKeepSettingsHint: "Desmarca para borrar también credenciales y ajustes en settings.json.",
    storageCleanupActiveBlocked: "No se puede limpiar mientras haya trabajos o lotes activos. Espera a que terminen o cancélalos primero.",
    storageCleanupConfirmLabel: "Escribe YES (en mayúsculas) para confirmar la eliminación definitiva:",
    storageCleanupConfirmPlaceholder: "YES",
    storageCleanupConfirmButton: "Eliminar definitivamente",
    storageCleanupRunning: "Eliminando…",
    storageCleanupDone: "Se eliminaron {0} archivo(s) ({1}) y se reinició la base de generaciones.",
    storageCleanupSkipped: "No se pudieron eliminar {0} archivo(s) (posiblemente en uso).",
    storageCleanupFilesCount: "{0} archivos",
    updateAvailable: "ForgeHub v{0} disponible",
    updateDownload: "Descargar",
    updateDetails: "Novedades",
    updateCheck: "Buscar actualizaciones",
    updateUpToDate: "v{0} — actualizado",
    updateNoReleases: "v{0} — sin releases publicadas",
    updateFailed: "Error al buscar actualizaciones",

    promptPlaceholder: "Prompt — escribe __ para wildcards (ej. __pmp/act*__)",
    browseOptions: "Ver opciones",
    typePlaceholder: "Escribe…",
    send: "Enviar",

    backendUrl: "URL del backend",
    backendUrlHint: "Vacío = mismo origen (GUI servida por el backend)",
    chatModel: "Modelo de chat",
    backendGguf: "GGUF (local)",
    backendHf: "HF Transformers",
    model: "Modelo",
    maxTokens: "Max tokens",
    temperature: "Temperatura",
    enableThinking: "Activar thinking",
    noWorkflowSelected: "Ningún workflow seleccionado",
    welcomeTitle: "Hola, soy ForgeHub",
    welcomeBody: "Selecciona un workflow y dime qué hacer. Puedo ajustar parámetros y ejecutarlo en ComfyUI.",
    userInitial: "U",
    assistantInitial: "Q",
    thinking: "Pensando",
    placeholder: "ej. pon 25 steps y lanza el workflow...",
    addImage: "Añadir imagen",
    output: "Salida",
    thinkingStatus: "Qwen está pensando…",
    errorPrefix: "Error: {0}",

    modeWorkflows: "Workflows",
    modeOutputs: "Salidas",
    expandToLibrary: "Expandir a Biblioteca",
    librarySearchPlaceholder: "Buscar prompts, metadatos, parámetros, workflows… (/)",
    libraryFavorites: "Favoritos",
    libraryAllMedia: "Todos los medios",
    libraryWorkflowsFilter: "Workflows",
    libraryUnlinkedOutputs: "Externos / Otros",
    librarySubfoldersFilter: "Carpetas",
    libraryRootFolder: "Raíz",
    libraryDateFilter: "Período",
    libraryDateAll: "Todo",
    libraryDateToday: "Hoy",
    libraryDate7d: "7d",
    libraryDate30d: "30d",
    librarySortNewest: "Más recientes",
    librarySortOldest: "Más antiguos",
    librarySortLargest: "Mayor tamaño",
    librarySortName: "Nombre A–Z",
    librarySortFavorites: "Favoritos primero",
    libraryReindex: "Sincronizar carpeta",
    libraryReindexing: "Sincronizando…",
    libraryReindexDone: "Sincronizado ({0} archivos, +{1} nuevos)",
    libraryClearFilters: "Limpiar filtros",
    libraryNoResults: "Ninguna salida coincide con la búsqueda o filtros actuales.",
    libraryStorageUsage: "{0} archivos · {1}",
    librarySelectHint: "Selecciona una imagen, vídeo o audio para inspeccionar su prompt y metadatos.",
    libraryInspectorToggle: "Alternar inspector",
    libraryFavoriteAdd: "Añadir a favoritos (F)",
    libraryFavoriteRemove: "Quitar de favoritos (F)",
    libraryBatchFavorite: "Favorito",
    libraryBatchUnfavorite: "Quitar favorito",
    libraryDeleteFavoritesConfirm: "Atención: {0} elemento(s) seleccionado(s) están marcados como Favoritos. ¿Eliminar definitivamente?",
    libraryOpenFullscreen: "Abrir en pantalla completa",

    libraryCollections: "Colecciones",
    libraryNewCollection: "Nueva colección",
    libraryCollectionNamePlaceholder: "Nombre de la colección…",
    libraryRenameCollection: "Renombrar colección",
    libraryDeleteCollectionConfirm: "¿Eliminar la colección '{0}'? Los archivos en disco no se borrarán.",
    libraryNoCollections: "Sin colecciones aún",
    libraryAddToCollection: "Añadir a colección",
    libraryRemoveFromCollection: "Quitar de la colección",
    libraryTags: "Etiquetas",
    libraryAddTag: "Añadir etiqueta",
    libraryAddTagPlaceholder: "+ Añadir etiqueta…",
    libraryBatchAddTag: "Etiquetar",
    libraryNotes: "Notas",
    libraryNotesPlaceholder: "Añadir notas personales (buscables)…",
    libraryNotesSaved: "Guardado",
    libraryLayoutGrid: "Cuadrícula uniforme",
    libraryLayoutMasonry: "Diseño Masonry",
    libraryDensitySmall: "Compacto",
    libraryDensityMedium: "Medio",
    libraryDensityLarge: "Grande",
    libraryGroupByDate: "Agrupar por fecha",
    libraryHoverPreview: "Vista previa de vídeo al pasar el ratón",
    libraryDateGroupToday: "Hoy",
    libraryDateGroupYesterday: "Ayer",
    libraryDateGroupThisWeek: "Esta semana",
    libraryDateGroupThisMonth: "Este mes",
    lightboxZoomIn: "Acercar (+)",
    lightboxZoomOut: "Alejar (-)",
    lightboxZoomReset: "Restablecer zoom (0)",
    lightboxPrevFrame: "Fotograma anterior (,)",
    lightboxNextFrame: "Fotograma siguiente (.)",
    lightboxLoop: "Bucle (L)",
    lightboxSpeed: "Velocidad",

    libraryBatchEdit: "Edición por lotes",
    libraryBatchTitle: "Edición por lotes ({0})",
    libraryBatchSummary: "{0} seleccionados · {1} · {2} fav.",
    libraryBatchTagsApplyAll: "Aplicar a todos",
    libraryBatchTagsRemoveAll: "Quitar de todos",
    libraryBatchNotesCount: "{0}/{1} ya tienen notas",
    libraryBatchNotesAppend: "Añadir",
    libraryBatchNotesReplace: "Reemplazar",
    libraryBatchNotesClear: "Borrar notas",
    libraryBatchNotesClearConfirm: "¿Borrar las notas personales de los {0} elementos seleccionados?",
    libraryBatchNotesReplaceWarn: "El modo Reemplazar sobrescribirá las notas existentes en {0} elemento(s).",
    libraryBatchApplyNotes: "Aplicar notas",
    libraryBatchCreateAndAdd: "Nueva colección y añadir…",
    libraryBatchApplied: "Aplicado",

    libraryDateCustom: "Personalizado",
    libraryDateFrom: "Desde",
    libraryDateTo: "Hasta",
    libraryTimelineCalendar: "Calendario",
    libraryTimelineAllDates: "Todas las fechas",
    libraryTimelineNoDates: "Sin elementos con fecha",
    libraryTimelineFilterMonth: "Filtrar mes completo",
    libraryTimelineModeDay: "Día",
    libraryTimelineModeRange: "Rango",
    libraryTimelineRangeHint: "Haz clic en el día inicial y luego en el final",
    libraryTimelinePrevMonth: "Mes activo anterior",
    libraryTimelineNextMonth: "Mes activo siguiente",
    libraryGroupIsolate: "Filtrar este período",
    libraryGroupSelect: "Seleccionar grupo",
    libraryGroupDeselect: "Deseleccionar grupo",
    librarySearchDateHint: "Admite date:AAAA-MM, date:AAAA-MM-DD, after:, before:",
  },
};

export function format(template: string, ...args: unknown[]): string {
  return template.replace(/\{(\d+)\}/g, (_, index) => String(args[Number(index)] ?? ""));
}

interface LangCtx {
  lang: Language;
  setLang: (l: Language) => void;
}

export const LangContext = createContext<LangCtx>({ lang: "en", setLang: () => { } });

export const useLang = () => useContext(LangContext);
export const useT = (): Translations => translations[useLang().lang] ?? translations.en;
