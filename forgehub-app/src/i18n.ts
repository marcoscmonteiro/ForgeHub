import { createContext, useContext } from "react";

export type Language = "en" | "it" | "es" | "pt";

export const LANGUAGES: Array<{ id: Language; label: string }> = [
  { id: "en", label: "English" },
  { id: "it", label: "Italiano" },
  { id: "es", label: "Español" },
  { id: "pt", label: "Português" },
];

const LANG_KEY = "forgehub.lang";

export function getStoredLang(): Language {
  const v = localStorage.getItem(LANG_KEY);
  return v === "it" || v === "es" || v === "pt" ? v : "en";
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
  settingsTabComfyCloud: string;
  comfyCloudTitle: string;
  comfyCloudBaseUrl: string;
  comfyCloudBaseUrlHint: string;
  comfyCloudTestConn: string;
  comfyCloudTesting: string;
  comfyCloudConnected: string;
  comfyCloudGetKey: string;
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

  // Phase 3: Compare A/B, Reveal, Rename, Export, Cleanup protection
  libraryCompare: string;
  compareTitle: string;
  compareSideBySide: string;
  compareSplitSlider: string;
  compareSwap: string;
  compareOnlyDiffs: string;
  compareMetadataDiff: string;
  compareNoDiffs: string;
  compareField: string;
  comparePlaySync: string;
  comparePauseSync: string;
  compareRestartSync: string;
  compareFileSize: string;
  compareCreated: string;
  compareWorkflow: string;
  compareElapsed: string;
  compareCost: string;
  comparePrompt: string;
  compareExpandedPrompt: string;
  libraryShowInFolder: string;
  libraryOpenOutputsFolder: string;
  libraryRename: string;
  libraryRenamePlaceholder: string;
  libraryRenameError: string;
  libraryExport: string;
  exportTitle: string;
  exportScope: string;
  exportScopeSelected: string;
  exportScopeFavorites: string;
  exportScopeCollection: string;
  exportDestLabel: string;
  exportDestPlaceholder: string;
  exportBrowse: string;
  exportIncludeMeta: string;
  exportConflictLabel: string;
  exportConflictSkip: string;
  exportConflictRename: string;
  exportStart: string;
  exportRunning: string;
  exportDone: string;
  exportOpenDest: string;
  storageCleanupPreserveFavorites: string;
  storageCleanupPreserveFavoritesHint: string;
  storageCleanupFavoritesBadge: string;
  storageCleanupPreservedDone: string;
  libraryCleanupPreset: string;
  libraryExcludeFavoritesChip: string;

  // Video Editor
  modeEditor: string;
  modeStudio: string;
  studioEditMeta: string;
  studioCloneToCustom: string;
  studioTabCustom: string;
  studioTabClone: string;
  studioTabComfy: string;
  studioTabImport: string;
  studioSave: string;
  studioSaveAndRun: string;
  studioSync: string;
  studioDelete: string;
  studioDeleteRemoteConfirm: string;
  studioNodesTitle: string;
  studioParamsTitle: string;
  studioPreviewTitle: string;
  studioJsonMode: string;
  studioVisualMode: string;
  studioNoSelection: string;
  studioDownloadAndEdit: string;
  studioImportedBadge: string;
  studioDropJsonHint: string;
  studioWidgetLabel: string;
  studioRoleLabel: string;
  studioRoleNone: string;
  studioRolePrimaryPrompt: string;
  studioRolePromptModifier: string;
  studioRoleRandomSeed: string;
  studioRoleEnhancerToggle: string;
  studioRoleBypassToggle: string;
  studioRoleMediaImage: string;
  studioRoleMediaVideo: string;
  studioRoleMediaAudio: string;
  studioRoleResolutionSplit: string;
  studioTargetReadonly: string;
  studioChangeBinding: string;
  studioKeyDuplicate: string;
  studioKeyIdLabel: string;
  studioSectionLabel: string;
  studioSetPrimaryPrompt: string;
  studioPrimaryPromptBadge: string;
  studioSearchOptionsPlaceholder: string;
  studioWildcardPrefix: string;
  studioMaxImages: string;
  studioParentToggle: string;
  studioAdvancedParam: string;
  studioPrependPrompt: string;
  studioCastType: string;
  studioSplits: string;
  studioAddParam: string;
  studioAddPromptModifier: string;
  studioAddResolutionSplit: string;
  studioAddCustomParam: string;
  studioBypassGroups: string;
  studioAddBypassGroup: string;
  studioCreateBypassToggle: string;
  studioMoreWorkflowMeta: string;
  studioDragToReorder: string;
  studioStandardKeys: string;
  studioValidate: string;
  studioValidationPassed: string;
  studioValidationErrors: string;
  studioValidationWarnings: string;
  studioValidationInfos: string;
  studioAutoFix: string;
  studioAutoFixAll: string;
  studioJumpToCard: string;
  studioSaveAnyway: string;
  studioReviewIssues: string;
  studioSaveValidationTitle: string;
  studioSeedRandomHint: string;
  editorTitle: string;
  editorSources: string;
  editorAddFromOutputs: string;
  editorAddAllFull: string;
  editorEmptyTitle: string;
  editorEmptyHint: string;
  editorGoToOutputs: string;
  editorTrimIn: string;
  editorTrimOut: string;
  editorSetIn: string;
  editorSetOut: string;
  editorResetTrim: string;
  editorPlaySelection: string;
  editorStepBack: string;
  editorStepForward: string;
  editorSelectedDuration: string;
  editorAddCutToTimeline: string;
  editorAddFullToTimeline: string;
  editorUpdateSegment: string;
  editorCancelEditSegment: string;
  editorMuteSegment: string;
  editorTimelineTitle: string;
  editorTimelineEmpty: string;
  editorTimelineTotal: string;
  editorClearTimeline: string;
  editorExportTitle: string;
  editorFilename: string;
  editorSaveToOutputs: string;
  editorSubfolder: string;
  editorDownloadFile: string;
  editorDestinationRequired: string;
  editorModeLabel: string;
  editorModeReencode: string;
  editorModeCopy: string;
  editorFormatLabel: string;
  editorQualityLabel: string;
  editorQualityHigh: string;
  editorQualityBalanced: string;
  editorQualityCompact: string;
  editorResolutionLabel: string;
  editorResolutionAuto: string;
  editorResolutionFirst: string;
  editorFitLabel: string;
  editorFitContain: string;
  editorFitCover: string;
  editorIncludeAudio: string;
  editorExportBtn: string;
  editorRendering: string;
  editorRenderDone: string;
  editorRenderCancelled: string;
  editorOpenInOutputs: string;
  editorExportToFolder: string;
  editorRevealFile: string;
  editorDuplicateSegment: string;
  editorMoveLeft: string;
  editorMoveRight: string;
  editorRemoveSource: string;
  editorNoAudioTrack: string;
  libraryEditVideos: string;
  libraryEditVideo: string;
  libraryEditVideosTooltip: string;
  editorModeTrimClip: string;
  editorModeSequencePreview: string;
  editorPreviewSequenceBtn: string;
  editorSequenceSegmentCounter: string;
  editorSequenceLoop: string;
  editorSequenceRestart: string;
  editorSequencePrev: string;
  editorSequenceNext: string;
  editorDragToReorder: string;
  editorEditSegmentCut: string;
  editorSaveProject: string;
  editorSaveProjectTitle: string;
  editorProjectNamePlaceholder: string;
  editorProjectSaved: string;
  editorOpenProject: string;
  editorExportProjectFile: string;
  editorImportProjectFile: string;
  editorAutosaveBanner: string;
  editorAutosaveRestored: string;
  editorAutosaveSavedAt: string;
  editorProjectsTabDrafts: string;
  editorProjectsTabOutputs: string;
  editorProjectsEmptyDrafts: string;
  editorProjectsEmptyOutputs: string;
  editorProjectsAutosaveLabel: string;
  editorProjectsMissingBadge: string;
  editorProjectsMissingWarning: string;
  editorRestoreFromMeta: string;
  editorDownloadProjectFile: string;
  editorProjectFileSavedHint: string;
  editorConfirmRestoreTitle: string;
  editorConfirmRestoreBody: string;
  editorConfirmReplace: string;
  editorConfirmAppend: string;
  editorProjectDeleteConfirm: string;
  editorImportInvalidFile: string;
  editorUndo: string;
  editorRedo: string;
  editorSegmentEffectsTitle: string;
  editorEffectsBtn: string;
  editorResetEffects: string;
  editorSpeedLabel: string;
  editorDirectionLabel: string;
  editorDirNormal: string;
  editorDirReverse: string;
  editorDirBoomerang: string;
  editorReverseLimitHint: string;
  editorVolumeLabel: string;
  editorFadeInLabel: string;
  editorFadeOutLabel: string;
  editorTransitionLabel: string;
  editorTransNone: string;
  editorTransFade: string;
  editorTransFadeBlack: string;
  editorTransWipeLeft: string;
  editorTransWipeRight: string;
  editorTransSlideLeft: string;
  editorTransDissolve: string;
  editorTransitionDuration: string;
  editorTransitionClamped: string;
  editorApplyTransitionAll: string;
  editorPreviewReverseNotice: string;
  editorPreviewVolBoostNotice: string;
  editorBadgeFade: string;
  editorJumpLastFrame: string;
  editorCaptureFrame: string;
  editorCaptureSaveFrames: string;
  editorCaptureUseWorkflow: string;
  editorCaptureCopy: string;
  editorCaptureDownload: string;
  editorFrameSavedToast: string;
  editorFrameCopiedToast: string;
  editorFrameCopyFailed: string;
  editorSplitAtPlayhead: string;
  editorSplitHint: string;
  editorSplitToast: string;
  editorUseVideoInWorkflow: string;
  editorNoWorkflowInputSlot: string;
  editorWorkflowNoImageSlot: string;
  editorAddImageBtn: string;
  editorPickImageTitle: string;
  editorNoImagesFound: string;
  editorImageDurationLabel: string;
  editorAddImageToTimeline: string;
  editorKenBurnsLabel: string;
  editorKbNone: string;
  editorKbZoomIn: string;
  editorKbZoomOut: string;
  editorKbPanLeft: string;
  editorKbPanRight: string;
  editorTextOverlayLabel: string;
  editorTextPlaceholder: string;
  editorTextTop: string;
  editorTextCenter: string;
  editorTextBottom: string;
  editorTextSize: string;
  editorTextBoxOpacity: string;
  editorTextClear: string;
  editorAudioTrackTitle: string;
  editorAudioPickOutputs: string;
  editorAudioUpload: string;
  editorAudioNoFiles: string;
  editorAudioDuckingLabel: string;
  editorAudioOffsetLabel: string;
  editorAudioLoopLabel: string;
  editorAudioDisabledGifHint: string;
  editorHwAccelLabel: string;
  editorHwAuto: string;
  editorHwCpu: string;
  editorAnimatedNoAudioHint: string;
  editorImageBadge: string;
  ctxUseAudioInEditor: string;
  editorAudioAddedToast: string;

  // Media cards, duration, editor queue & context menu
  librarySortLongest: string;
  librarySortShortest: string;
  cardInEditor: string;
  cardAddToEditor: string;
  cardAlreadyInEditor: string;
  cardEditableProject: string;
  cardHasAudio: string;
  editorAddedToast: string;
  editorOpenNow: string;
  ctxAddToEditor: string;
  ctxOpenInEditor: string;
  ctxCompareWithSelected: string;
  ctxCopyPrompt: string;
  ctxCopyExpandedPrompt: string;
  ctxCopyParams: string;
  ctxCopyPath: string;
  ctxCopyImage: string;
  ctxPathCopied: string;
  ctxImageCopied: string;
  ctxFilterWorkflow: string;
  ctxFilterDay: string;
  ctxCollections: string;
  ctxLoadingMeta: string;
  ctxBatchHeader: string;
  ctxBatchAddToEditor: string;
  ctxBatchOpenInEditor: string;

  // Wildcards Manager & Editor
  wildcardsManager: string;
  wildcardsManageBtn: string;
  wildcardsSaveSelection: string;
  wildcardsSearchPlaceholder: string;
  wildcardsSearchContent: string;
  wildcardsFilterAll: string;
  wildcardsFilterCustom: string;
  wildcardsFilterOverrides: string;
  wildcardsFilterGarage: string;
  wildcardsFilterWorkflow: string;
  wildcardsNew: string;
  wildcardsImport: string;
  wildcardsExport: string;
  wildcardsInsertPrompt: string;
  wildcardsCopyToken: string;
  wildcardsTokenCopied: string;
  wildcardsCustomizeOverride: string;
  wildcardsCloneCustom: string;
  wildcardsRestoreDefault: string;
  wildcardsRename: string;
  wildcardsDelete: string;
  wildcardsModeVisual: string;
  wildcardsModeCode: string;
  wildcardsGarageNotice: string;
  wildcardsOverrideNotice: string;
  wildcardsAddItem: string;
  wildcardsPasteList: string;
  wildcardsPastePlaceholder: string;
  wildcardsPasteApply: string;
  wildcardsDeduplicate: string;
  wildcardsSortAZ: string;
  wildcardsAiGenerate: string;
  wildcardsFilterItems: string;
  wildcardsUnsaved: string;
  wildcardsDiscard: string;
  wildcardsSave: string;
  wildcardsSaved: string;
  wildcardsPlaygroundTitle: string;
  wildcardsPlaygroundTemplate: string;
  wildcardsPlaygroundCount: string;
  wildcardsPlaygroundSeed: string;
  wildcardsPlaygroundReroll: string;
  wildcardsPlaygroundUnresolved: string;
  wildcardsPlaygroundDirtyHint: string;
  wildcardsUsedBy: string;
  wildcardsUsedByNone: string;
  wildcardsNoSelection: string;
  wildcardsCreateTitle: string;
  wildcardsKeyLabel: string;
  wildcardsCreateBtn: string;
  wildcardsConfirmDiscard: string;
  wildcardsConfirmDelete: string;
  wildcardsConfirmRestore: string;
  wildcardsAiTitle: string;
  wildcardsAiPromptPlaceholder: string;
  wildcardsAiCount: string;
  wildcardsAiUseSyntax: string;
  wildcardsAiRun: string;
  wildcardsAiAddSelected: string;
  wildcardsAiNeedLlm: string;
  wildcardsAiOpenSettings: string;
  wildcardsImportTitle: string;
  wildcardsImportChooseFile: string;
  wildcardsImportNamespace: string;
  wildcardsImportConflict: string;
  wildcardsConflictRename: string;
  wildcardsConflictSkip: string;
  wildcardsConflictOverwrite: string;
  wildcardsImportPrefixYaml: string;
  wildcardsImportRun: string;
  wildcardsExportScope: string;
  wildcardsExportAllUser: string;
  wildcardsExportSelectedKey: string;
  wildcardsExportFormat: string;
  wildcardsExportDownload: string;
  wildcardsExpandAll: string;
  wildcardsCollapseAll: string;
  wildcardsFolderToggleHint: string;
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
    settingsTabComfyCloud: "Comfy Cloud",
    comfyCloudTitle: "Comfy Cloud (cloud.comfy.org)",
    comfyCloudBaseUrl: "Base URL",
    comfyCloudBaseUrlHint: "Default: https://cloud.comfy.org (or a Comfy API Deployment URL).",
    comfyCloudTestConn: "Test connection",
    comfyCloudTesting: "Testing…",
    comfyCloudConnected: "Connected",
    comfyCloudGetKey: "Manage Comfy Cloud API keys",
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

    libraryCompare: "Compare (A/B)",
    compareTitle: "Compare A / B",
    compareSideBySide: "Side by side",
    compareSplitSlider: "Split slider",
    compareSwap: "Swap A ↔ B (S)",
    compareOnlyDiffs: "Show differences only",
    compareMetadataDiff: "Metadata & parameters diff",
    compareNoDiffs: "No metadata differences found between A and B.",
    compareField: "Field",
    comparePlaySync: "Play in sync (Space)",
    comparePauseSync: "Pause (Space)",
    compareRestartSync: "Restart both",
    compareFileSize: "File size",
    compareCreated: "Created",
    compareWorkflow: "Workflow",
    compareElapsed: "Runtime",
    compareCost: "Cost",
    comparePrompt: "Prompt",
    compareExpandedPrompt: "Expanded prompt",
    libraryShowInFolder: "Show in folder",
    libraryOpenOutputsFolder: "Open outputs folder",
    libraryRename: "Rename file",
    libraryRenamePlaceholder: "New filename…",
    libraryRenameError: "Could not rename file.",
    libraryExport: "Export…",
    exportTitle: "Export media to folder",
    exportScope: "Items to export",
    exportScopeSelected: "Selected ({0})",
    exportScopeFavorites: "All Favorites ({0})",
    exportScopeCollection: "Collection",
    exportDestLabel: "Destination folder",
    exportDestPlaceholder: "Choose or enter destination folder path…",
    exportBrowse: "Browse…",
    exportIncludeMeta: "Also copy .meta.json sidecar files",
    exportConflictLabel: "If file already exists",
    exportConflictSkip: "Skip existing",
    exportConflictRename: "Rename (_1, _2)",
    exportStart: "Export files",
    exportRunning: "Exporting…",
    exportDone: "Exported {0} file(s) ({1}){2}.",
    exportOpenDest: "Open folder",
    storageCleanupPreserveFavorites: "Preserve Favorites ({0} items · {1})",
    storageCleanupPreserveFavoritesHint: "Keeps favorited files, their tags/notes/collections, and linked job history while deleting everything else.",
    storageCleanupFavoritesBadge: "{0} favorite(s) protected ({1})",
    storageCleanupPreservedDone: " {0} favorite(s) preserved.",
    libraryCleanupPreset: "Cleanup: non-fav 30d+",
    libraryExcludeFavoritesChip: "Non-favorites only",

    modeEditor: "Editor",
    modeStudio: "Studio",
    studioEditMeta: "Edit in Studio (.meta)",
    studioCloneToCustom: "Clone to Custom",
    studioTabCustom: "Custom",
    studioTabClone: "Clone RunPod",
    studioTabComfy: "Comfy.org",
    studioTabImport: "Import JSON",
    studioSave: "Save",
    studioSaveAndRun: "Save & Open",
    studioSync: "Sync from Comfy.org",
    studioDelete: "Delete",
    studioDeleteRemoteConfirm: "Also delete remote workflow on Comfy.org",
    studioNodesTitle: "Graph Nodes",
    studioParamsTitle: "Form & Parameters (.meta)",
    studioPreviewTitle: "Live Preview",
    studioJsonMode: "JSON",
    studioVisualMode: "Visual",
    studioNoSelection: "Select a custom workflow, clone an official RunPod recipe, download from Comfy.org, or import an API JSON file.",
    studioDownloadAndEdit: "Download & Edit",
    studioImportedBadge: "Imported",
    studioDropJsonHint: "Drop a ComfyUI API JSON file here or click to browse",
    studioWidgetLabel: "Display Widget",
    studioRoleLabel: "Role",
    studioRoleNone: "None (plain field)",
    studioRolePrimaryPrompt: "Primary prompt",
    studioRolePromptModifier: "Prompt modifier",
    studioRoleRandomSeed: "Random seed (-1)",
    studioRoleEnhancerToggle: "Enhancer toggle",
    studioRoleBypassToggle: "Bypass toggle",
    studioRoleMediaImage: "Image input",
    studioRoleMediaVideo: "Video input",
    studioRoleMediaAudio: "Audio input",
    studioRoleResolutionSplit: "Resolution split",
    studioTargetReadonly: "Target (read-only)",
    studioChangeBinding: "Change binding…",
    studioKeyDuplicate: "This key is already used by another field.",
    studioKeyIdLabel: "Key (unique ID)",
    studioSectionLabel: "Section",
    studioSetPrimaryPrompt: "Set as Primary Prompt",
    studioPrimaryPromptBadge: "Primary Prompt",
    studioSearchOptionsPlaceholder: "Search options…",
    studioWildcardPrefix: "Wildcard prefix",
    studioMaxImages: "Max images",
    studioParentToggle: "Parent toggle (optional)",
    studioAdvancedParam: "Advanced (key / target / cast / splits)",
    studioPrependPrompt: "Prepend before main prompt",
    studioCastType: "Cast value",
    studioSplits: "Split WxH into targets (comma-separated)",
    studioAddParam: "+ Add parameter",
    studioAddPromptModifier: "Prompt Modifier (Style / Camera)",
    studioAddResolutionSplit: "Resolution Picker (splits WxH)",
    studioAddCustomParam: "Custom Parameter",
    studioBypassGroups: "Bypass Groups (optional toggles)",
    studioAddBypassGroup: "Add group",
    studioCreateBypassToggle: "Add toggle",
    studioMoreWorkflowMeta: "More settings (tags, order, endpoint)",
    studioDragToReorder: "Drag to reorder",
    studioStandardKeys: "Standard keys",
    studioValidate: "Validate",
    studioValidationPassed: "Workflow valid — no issues found",
    studioValidationErrors: "errors",
    studioValidationWarnings: "warnings",
    studioValidationInfos: "suggestions",
    studioAutoFix: "Auto-fix",
    studioAutoFixAll: "Auto-fix all",
    studioJumpToCard: "Go to field",
    studioSaveAnyway: "Save anyway",
    studioReviewIssues: "Review & fix",
    studioSaveValidationTitle: "Issues found before saving",
    studioSeedRandomHint: "Use -1 for a random seed on each run",
    editorTitle: "Video Editor",
    editorSources: "Selected Clips",
    editorAddFromOutputs: "Add from Outputs",
    editorAddAllFull: "Add all to timeline",
    editorEmptyTitle: "No videos in the editor yet",
    editorEmptyHint: "Select one or more videos in Outputs (multi-select or inspector) to trim and join them here.",
    editorGoToOutputs: "Browse Outputs",
    editorTrimIn: "In",
    editorTrimOut: "Out",
    editorSetIn: "Set In (I)",
    editorSetOut: "Set Out (O)",
    editorResetTrim: "Reset trim",
    editorPlaySelection: "Loop selection",
    editorStepBack: "Step back 1 frame (←)",
    editorStepForward: "Step forward 1 frame (→)",
    editorSelectedDuration: "Selection",
    editorAddCutToTimeline: "Add cut to timeline",
    editorAddFullToTimeline: "Add full clip",
    editorUpdateSegment: "Update segment",
    editorCancelEditSegment: "Cancel edit",
    editorMuteSegment: "Mute audio",
    editorTimelineTitle: "Join Sequence",
    editorTimelineEmpty: "Preview a clip above, mark In / Out points (optional), and add segments to build your video.",
    editorTimelineTotal: "{0} segment(s) · Total {1}",
    editorClearTimeline: "Clear sequence",
    editorExportTitle: "Export Video",
    editorFilename: "Output filename",
    editorSaveToOutputs: "Save to Outputs library",
    editorSubfolder: "Outputs subfolder",
    editorDownloadFile: "Download file via browser/app",
    editorDestinationRequired: "Enable 'Save to Outputs' or 'Download' to export.",
    editorModeLabel: "Processing mode",
    editorModeReencode: "Normalized (frame-accurate)",
    editorModeCopy: "Fast stream copy (if compatible)",
    editorFormatLabel: "Format",
    editorQualityLabel: "Quality",
    editorQualityHigh: "High",
    editorQualityBalanced: "Balanced",
    editorQualityCompact: "Compact",
    editorResolutionLabel: "Resolution",
    editorResolutionAuto: "Auto (max)",
    editorResolutionFirst: "Match first clip",
    editorFitLabel: "Aspect fit",
    editorFitContain: "Contain (letterbox)",
    editorFitCover: "Cover (center crop)",
    editorIncludeAudio: "Include audio tracks",
    editorExportBtn: "Render & Export",
    editorRendering: "Rendering…",
    editorRenderDone: "Video rendered successfully!",
    editorRenderCancelled: "Render cancelled.",
    editorOpenInOutputs: "View in Outputs",
    editorExportToFolder: "Export to folder…",
    editorRevealFile: "Show in folder",
    editorDuplicateSegment: "Duplicate segment",
    editorMoveLeft: "Move earlier",
    editorMoveRight: "Move later",
    editorRemoveSource: "Remove from sources",
    editorNoAudioTrack: "No audio",
    libraryEditVideos: "Cut / Join ({0})",
    libraryEditVideo: "Cut / Edit video",
    libraryEditVideosTooltip: "Open selected video(s) in the Video Editor",
    editorModeTrimClip: "Trim Clip",
    editorModeSequencePreview: "Preview Assembled",
    editorPreviewSequenceBtn: "Preview Sequence",
    editorSequenceSegmentCounter: "Segment {0} / {1}",
    editorSequenceLoop: "Loop sequence",
    editorSequenceRestart: "Restart",
    editorSequencePrev: "Previous segment",
    editorSequenceNext: "Next segment",
    editorDragToReorder: "Drag to reorder",
    editorEditSegmentCut: "Edit cut",
    editorSaveProject: "Save Project",
    editorSaveProjectTitle: "Save Video Editor Project",
    editorProjectNamePlaceholder: "Project name…",
    editorProjectSaved: "Project saved",
    editorOpenProject: "Open Project",
    editorExportProjectFile: "Export .fhproj.json",
    editorImportProjectFile: "Import .fhproj.json",
    editorAutosaveBanner: "An autosaved editing session is available ({0} segment(s) · {1}).",
    editorAutosaveRestored: "Restore autosave",
    editorAutosaveSavedAt: "Autosaved",
    editorProjectsTabDrafts: "Saved Drafts ({0})",
    editorProjectsTabOutputs: "Exported Videos (.fhproj.json) ({0})",
    editorProjectsEmptyDrafts: "No saved project drafts yet.",
    editorProjectsEmptyOutputs: "No exported videos with .fhproj.json project files found yet.",
    editorProjectsAutosaveLabel: "Latest Autosave",
    editorProjectsMissingBadge: "{0} missing clip(s)",
    editorProjectsMissingWarning: "Some original source clips from this project are missing from Outputs and were skipped: {0}",
    editorRestoreFromMeta: "Restore Project in Editor",
    editorDownloadProjectFile: "Download .fhproj.json",
    editorProjectFileSavedHint: "Project file saved: {0}",
    editorConfirmRestoreTitle: "Editor already has an active project",
    editorConfirmRestoreBody: "Load '{0}' ({1} segment(s) · {2}) by replacing your current workspace or appending to the existing sequence?",
    editorConfirmReplace: "Replace current project",
    editorConfirmAppend: "Append to sequence",
    editorProjectDeleteConfirm: "Delete saved project '{0}'?",
    editorImportInvalidFile: "Could not import project file: invalid or unsupported .fhproj.json.",
    editorUndo: "Undo (Ctrl+Z)",
    editorRedo: "Redo (Ctrl+Y)",
    editorSegmentEffectsTitle: "Segment #{0} Effects",
    editorEffectsBtn: "Speed, Direction & Audio Effects",
    editorResetEffects: "Reset effects",
    editorSpeedLabel: "Speed",
    editorDirectionLabel: "Direction",
    editorDirNormal: "Normal",
    editorDirReverse: "Reverse",
    editorDirBoomerang: "Boomerang",
    editorReverseLimitHint: "Max {0}s for Reverse / Boomerang",
    editorVolumeLabel: "Volume",
    editorFadeInLabel: "Fade In",
    editorFadeOutLabel: "Fade Out",
    editorTransitionLabel: "Transition",
    editorTransNone: "Cut (None)",
    editorTransFade: "Crossfade",
    editorTransFadeBlack: "Fade Black",
    editorTransWipeLeft: "Wipe Left",
    editorTransWipeRight: "Wipe Right",
    editorTransSlideLeft: "Slide Left",
    editorTransDissolve: "Dissolve",
    editorTransitionDuration: "Duration",
    editorTransitionClamped: "Effective duration clamped to {0}s",
    editorApplyTransitionAll: "Apply to all cuts",
    editorPreviewReverseNotice: "Reverse / Boomerang plays forward in preview — applied on render",
    editorPreviewVolBoostNotice: "Volume >100% boost applied on render",
    editorBadgeFade: "Fade",
    editorJumpLastFrame: "Jump to last frame (End)",
    editorCaptureFrame: "Capture Frame",
    editorCaptureSaveFrames: "Save PNG to Outputs (frames/)",
    editorCaptureUseWorkflow: "Use as Workflow Input",
    editorCaptureCopy: "Copy Frame to Clipboard",
    editorCaptureDownload: "Download PNG",
    editorFrameSavedToast: "Frame saved to Outputs: {0}",
    editorFrameCopiedToast: "Frame copied to clipboard",
    editorFrameCopyFailed: "Could not copy frame to clipboard",
    editorSplitAtPlayhead: "Split",
    editorSplitHint: "Split segment at current playhead",
    editorSplitToast: "Split at {0}",
    editorUseVideoInWorkflow: "Use in Workflow",
    editorNoWorkflowInputSlot: "The active workflow has no compatible input slot for this media.",
    editorWorkflowNoImageSlot: "Active workflow has no image input slot",
    editorAddImageBtn: "Add Image",
    editorPickImageTitle: "Add Image Card from Outputs",
    editorNoImagesFound: "No images found in Outputs.",
    editorImageDurationLabel: "Card Duration (s)",
    editorAddImageToTimeline: "Add Image to Sequence",
    editorKenBurnsLabel: "Motion (Ken Burns)",
    editorKbNone: "Static",
    editorKbZoomIn: "Zoom In",
    editorKbZoomOut: "Zoom Out",
    editorKbPanLeft: "Pan Left",
    editorKbPanRight: "Pan Right",
    editorTextOverlayLabel: "Text / Caption Overlay",
    editorTextPlaceholder: "Type caption or title text…",
    editorTextTop: "Top",
    editorTextCenter: "Center",
    editorTextBottom: "Bottom",
    editorTextSize: "Size",
    editorTextBoxOpacity: "Box",
    editorTextClear: "Clear text",
    editorAudioTrackTitle: "External Audio Track",
    editorAudioPickOutputs: "Pick from Outputs",
    editorAudioUpload: "Upload Audio",
    editorAudioNoFiles: "No audio files found in Outputs.",
    editorAudioDuckingLabel: "Video Audio",
    editorAudioOffsetLabel: "Offset (s)",
    editorAudioLoopLabel: "Loop audio",
    editorAudioDisabledGifHint: "External audio is disabled for GIF/WebP export.",
    editorHwAccelLabel: "Encoder",
    editorHwAuto: "Auto (GPU if available)",
    editorHwCpu: "CPU (libx264)",
    editorAnimatedNoAudioHint: "GIF and WebP are silent animated image formats.",
    editorImageBadge: "IMG",
    ctxUseAudioInEditor: "Use as Audio Track in Editor",
    editorAudioAddedToast: "Audio track set in Video Editor: {0}",

    librarySortLongest: "Longest duration",
    librarySortShortest: "Shortest duration",
    cardInEditor: "In Editor",
    cardAddToEditor: "Add to Video Editor",
    cardAlreadyInEditor: "Already in Video Editor",
    cardEditableProject: "Editable .fhproj.json project",
    cardHasAudio: "Contains audio",
    editorAddedToast: "Added {0} video(s) to Video Editor",
    editorOpenNow: "Open Editor",
    ctxAddToEditor: "Add to Video Editor",
    ctxOpenInEditor: "Open in Video Editor",
    ctxCompareWithSelected: "Compare A/B with selected",
    ctxCopyPrompt: "Copy prompt",
    ctxCopyExpandedPrompt: "Copy expanded prompt",
    ctxCopyParams: "Copy parameters (JSON)",
    ctxCopyPath: "Copy file path",
    ctxCopyImage: "Copy image",
    ctxPathCopied: "File path copied",
    ctxImageCopied: "Image copied to clipboard",
    ctxFilterWorkflow: "Filter by this workflow",
    ctxFilterDay: "Filter by this day",
    ctxCollections: "Collections",
    ctxLoadingMeta: "Loading metadata…",
    ctxBatchHeader: "{0} selected items",
    ctxBatchAddToEditor: "Add {0} video(s) to Editor",
    ctxBatchOpenInEditor: "Open {0} video(s) in Editor",
    wildcardsManager: "Wildcards Manager",
    wildcardsManageBtn: "Manage",
    wildcardsSaveSelection: "Save as wildcard",
    wildcardsSearchPlaceholder: "Search key…",
    wildcardsSearchContent: "Search inside items",
    wildcardsFilterAll: "All",
    wildcardsFilterCustom: "Custom",
    wildcardsFilterOverrides: "Overrides",
    wildcardsFilterGarage: "Garage",
    wildcardsFilterWorkflow: "Workflow",
    wildcardsNew: "New",
    wildcardsImport: "Import",
    wildcardsExport: "Export",
    wildcardsInsertPrompt: "Insert in prompt",
    wildcardsCopyToken: "Copy token",
    wildcardsTokenCopied: "Copied",
    wildcardsCustomizeOverride: "Customize (Override)",
    wildcardsCloneCustom: "Clone",
    wildcardsRestoreDefault: "Restore default",
    wildcardsRename: "Rename",
    wildcardsDelete: "Delete",
    wildcardsModeVisual: "Visual",
    wildcardsModeCode: "Code (YAML/TXT)",
    wildcardsGarageNotice: "Synced from ComfyUI-Garage (read-only). Click Customize to create a safe user override that survives sync updates.",
    wildcardsOverrideNotice: "Overriding Garage default ({0} items). Restoring removes your override and reverts to Garage.",
    wildcardsAddItem: "Add item",
    wildcardsPasteList: "Paste list",
    wildcardsPastePlaceholder: "Paste one entry per line…",
    wildcardsPasteApply: "Add lines",
    wildcardsDeduplicate: "Deduplicate",
    wildcardsSortAZ: "Sort A–Z",
    wildcardsAiGenerate: "AI Generate",
    wildcardsFilterItems: "Filter items…",
    wildcardsUnsaved: "Unsaved changes",
    wildcardsDiscard: "Discard",
    wildcardsSave: "Save",
    wildcardsSaved: "Saved",
    wildcardsPlaygroundTitle: "Live Playground",
    wildcardsPlaygroundTemplate: "Test template",
    wildcardsPlaygroundCount: "Samples",
    wildcardsPlaygroundSeed: "Seed (auto)",
    wildcardsPlaygroundReroll: "Re-roll",
    wildcardsPlaygroundUnresolved: "Unresolved:",
    wildcardsPlaygroundDirtyHint: "Testing saved version — save edits to preview changes",
    wildcardsUsedBy: "Used by",
    wildcardsUsedByNone: "No references found in wildcards or workflows",
    wildcardsNoSelection: "Select a wildcard from the tree or create a new one.",
    wildcardsCreateTitle: "Create new wildcard",
    wildcardsKeyLabel: "Wildcard key (e.g. custom/lighting/neon)",
    wildcardsCreateBtn: "Create",
    wildcardsConfirmDiscard: "Discard unsaved changes?",
    wildcardsConfirmDelete: "Delete user wildcard __{0}__?",
    wildcardsConfirmRestore: "Remove your override for __{0}__ and restore Garage default?",
    wildcardsAiTitle: "AI Wildcard Generator",
    wildcardsAiPromptPlaceholder: "Describe entries to generate (e.g. moody neon night alleys)…",
    wildcardsAiCount: "Count",
    wildcardsAiUseSyntax: "Use {a|b} variation syntax",
    wildcardsAiRun: "Generate",
    wildcardsAiAddSelected: "Add {0} selected",
    wildcardsAiNeedLlm: "Configure an LLM in Settings → Prompt Assist to use AI generation.",
    wildcardsAiOpenSettings: "Open LLM Settings",
    wildcardsImportTitle: "Import / Export Wildcards",
    wildcardsImportChooseFile: "Choose .yaml / .txt file",
    wildcardsImportNamespace: "Target namespace",
    wildcardsImportConflict: "On key conflict",
    wildcardsConflictRename: "Rename (keep both)",
    wildcardsConflictSkip: "Skip existing",
    wildcardsConflictOverwrite: "Overwrite",
    wildcardsImportPrefixYaml: "Prefix YAML keys with target namespace",
    wildcardsImportRun: "Import",
    wildcardsExportScope: "Scope",
    wildcardsExportAllUser: "All custom wildcards",
    wildcardsExportSelectedKey: "Selected key",
    wildcardsExportFormat: "Format",
    wildcardsExportDownload: "Download file",
    wildcardsExpandAll: "Expand all",
    wildcardsCollapseAll: "Collapse all",
    wildcardsFolderToggleHint: "Click or double-click to expand/collapse",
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
    settingsTabComfyCloud: "Comfy Cloud",
    comfyCloudTitle: "Comfy Cloud (cloud.comfy.org)",
    comfyCloudBaseUrl: "URL base",
    comfyCloudBaseUrlHint: "Predefinito: https://cloud.comfy.org (oppure URL di un Comfy API Deployment).",
    comfyCloudTestConn: "Verifica connessione",
    comfyCloudTesting: "Verifica…",
    comfyCloudConnected: "Connesso",
    comfyCloudGetKey: "Gestisci chiavi API Comfy Cloud",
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

    libraryCompare: "Confronta (A/B)",
    compareTitle: "Confronto A / B",
    compareSideBySide: "Affiancati",
    compareSplitSlider: "Cursore diviso",
    compareSwap: "Scambia A ↔ B (S)",
    compareOnlyDiffs: "Mostra solo differenze",
    compareMetadataDiff: "Diff metadati e parametri",
    compareNoDiffs: "Nessuna differenza nei metadati tra A e B.",
    compareField: "Campo",
    comparePlaySync: "Riproduci sincronizzati (Spazio)",
    comparePauseSync: "Pausa (Spazio)",
    compareRestartSync: "Riavvia entrambi",
    compareFileSize: "Dimensione",
    compareCreated: "Creato",
    compareWorkflow: "Workflow",
    compareElapsed: "Durata",
    compareCost: "Costo",
    comparePrompt: "Prompt",
    compareExpandedPrompt: "Prompt espanso",
    libraryShowInFolder: "Mostra nella cartella",
    libraryOpenOutputsFolder: "Apri cartella output",
    libraryRename: "Rinomina file",
    libraryRenamePlaceholder: "Nuovo nome file…",
    libraryRenameError: "Impossibile rinominare il file.",
    libraryExport: "Esporta…",
    exportTitle: "Esporta media in una cartella",
    exportScope: "Elementi da esportare",
    exportScopeSelected: "Selezionati ({0})",
    exportScopeFavorites: "Tutti i Preferiti ({0})",
    exportScopeCollection: "Collezione",
    exportDestLabel: "Cartella di destinazione",
    exportDestPlaceholder: "Scegli o inserisci il percorso di destinazione…",
    exportBrowse: "Sfoglia…",
    exportIncludeMeta: "Copia anche i file .meta.json",
    exportConflictLabel: "Se il file esiste già",
    exportConflictSkip: "Salta esistenti",
    exportConflictRename: "Rinomina (_1, _2)",
    exportStart: "Esporta file",
    exportRunning: "Esportazione…",
    exportDone: "Esportati {0} file ({1}){2}.",
    exportOpenDest: "Apri cartella",
    storageCleanupPreserveFavorites: "Conserva i Preferiti ({0} elementi · {1})",
    storageCleanupPreserveFavoritesHint: "Mantiene i file preferiti, i relativi tag/note/collezioni e la cronologia job collegata, eliminando tutto il resto.",
    storageCleanupFavoritesBadge: "{0} preferiti protetti ({1})",
    storageCleanupPreservedDone: " {0} preferiti conservati.",
    libraryCleanupPreset: "Pulizia: non pref. +30g",
    libraryExcludeFavoritesChip: "Solo non preferiti",

    modeEditor: "Editor",
    modeStudio: "Studio",
    studioEditMeta: "Modifica in Studio (.meta)",
    studioCloneToCustom: "Clona in Custom",
    studioTabCustom: "Custom",
    studioTabClone: "Clona RunPod",
    studioTabComfy: "Comfy.org",
    studioTabImport: "Importa JSON",
    studioSave: "Salva",
    studioSaveAndRun: "Salva e Apri",
    studioSync: "Aggiorna da Comfy.org",
    studioDelete: "Elimina",
    studioDeleteRemoteConfirm: "Elimina anche il workflow remoto su Comfy.org",
    studioNodesTitle: "Nodi del Grafo",
    studioParamsTitle: "Modulo e Parametri (.meta)",
    studioPreviewTitle: "Anteprima Live",
    studioJsonMode: "JSON",
    studioVisualMode: "Visuale",
    studioNoSelection: "Seleziona un workflow custom, clona un workflow RunPod, scarica da Comfy.org o importa un JSON API.",
    studioDownloadAndEdit: "Scarica e Modifica",
    studioImportedBadge: "Importato",
    studioDropJsonHint: "Trascina qui un file JSON API di ComfyUI o clicca per sfogliare",
    studioWidgetLabel: "Controllo Visivo",
    studioRoleLabel: "Ruolo",
    studioRoleNone: "Nessuno (campo semplice)",
    studioRolePrimaryPrompt: "Prompt principale",
    studioRolePromptModifier: "Modificatore del prompt",
    studioRoleRandomSeed: "Seed casuale (-1)",
    studioRoleEnhancerToggle: "Interruttore enhancer",
    studioRoleBypassToggle: "Interruttore bypass",
    studioRoleMediaImage: "Input immagine",
    studioRoleMediaVideo: "Input video",
    studioRoleMediaAudio: "Input audio",
    studioRoleResolutionSplit: "Divisione risoluzione",
    studioTargetReadonly: "Target (sola lettura)",
    studioChangeBinding: "Cambia collegamento…",
    studioKeyDuplicate: "Questa chiave è già usata da un altro campo.",
    studioKeyIdLabel: "Chiave (ID univoco)",
    studioSectionLabel: "Sezione",
    studioSetPrimaryPrompt: "Imposta come Prompt principale",
    studioPrimaryPromptBadge: "Prompt Principale",
    studioSearchOptionsPlaceholder: "Cerca opzioni…",
    studioWildcardPrefix: "Prefisso wildcard",
    studioMaxImages: "Max immagini",
    studioParentToggle: "Toggle padre (opzionale)",
    studioAdvancedParam: "Avanzate (key / target / cast / splits)",
    studioPrependPrompt: "Anteponi al prompt principale",
    studioCastType: "Converti valore",
    studioSplits: "Dividi WxH nei target (separati da virgola)",
    studioAddParam: "+ Aggiungi parametro",
    studioAddPromptModifier: "Modificatore Prompt (Stile / Camera)",
    studioAddResolutionSplit: "Selettore Risoluzione (split WxH)",
    studioAddCustomParam: "Parametro Personalizzato",
    studioBypassGroups: "Gruppi Bypass (toggle opzionali)",
    studioAddBypassGroup: "Aggiungi gruppo",
    studioCreateBypassToggle: "Aggiungi toggle",
    studioMoreWorkflowMeta: "Altre impostazioni (tag, ordine, endpoint)",
    studioDragToReorder: "Trascina per riordinare",
    studioStandardKeys: "Chiavi standard",
    studioValidate: "Valida",
    studioValidationPassed: "Workflow valido — nessun problema trovato",
    studioValidationErrors: "errori",
    studioValidationWarnings: "avvisi",
    studioValidationInfos: "suggerimenti",
    studioAutoFix: "Correggi",
    studioAutoFixAll: "Correggi tutto",
    studioJumpToCard: "Vai al campo",
    studioSaveAnyway: "Salva comunque",
    studioReviewIssues: "Rivedi e correggi",
    studioSaveValidationTitle: "Problemi trovati prima del salvataggio",
    studioSeedRandomHint: "Usa -1 per un seed casuale a ogni esecuzione",
    editorTitle: "Editor Video",
    editorSources: "Clip selezionate",
    editorAddFromOutputs: "Aggiungi da Output",
    editorAddAllFull: "Aggiungi tutto alla timeline",
    editorEmptyTitle: "Nessun video nell'editor",
    editorEmptyHint: "Seleziona uno o più video in Output (selezione multipla o ispettore) per tagliarli e unirli qui.",
    editorGoToOutputs: "Sfoglia Output",
    editorTrimIn: "Inizio",
    editorTrimOut: "Fine",
    editorSetIn: "Imposta Inizio (I)",
    editorSetOut: "Imposta Fine (O)",
    editorResetTrim: "Ripristina taglio",
    editorPlaySelection: "Loop selezione",
    editorStepBack: "Indietro 1 fotogramma (←)",
    editorStepForward: "Avanti 1 fotogramma (→)",
    editorSelectedDuration: "Selezione",
    editorAddCutToTimeline: "Aggiungi taglio alla timeline",
    editorAddFullToTimeline: "Aggiungi intero",
    editorUpdateSegment: "Aggiorna segmento",
    editorCancelEditSegment: "Annulla modifica",
    editorMuteSegment: "Silenzia audio",
    editorTimelineTitle: "Sequenza di unione",
    editorTimelineEmpty: "Guarda l'anteprima sopra, imposta Inizio / Fine (opzionale) e aggiungi i segmenti.",
    editorTimelineTotal: "{0} segmento/i · Totale {1}",
    editorClearTimeline: "Svuota sequenza",
    editorExportTitle: "Esporta Video",
    editorFilename: "Nome file di output",
    editorSaveToOutputs: "Salva nella libreria Output",
    editorSubfolder: "Sottocartella Output",
    editorDownloadFile: "Scarica file dal browser/app",
    editorDestinationRequired: "Attiva 'Salva in Output' o 'Scarica' per esportare.",
    editorModeLabel: "Modalità di elaborazione",
    editorModeReencode: "Normalizzato (preciso al frame)",
    editorModeCopy: "Copia diretta veloce (se compatibile)",
    editorFormatLabel: "Formato",
    editorQualityLabel: "Qualità",
    editorQualityHigh: "Alta",
    editorQualityBalanced: "Bilanciata",
    editorQualityCompact: "Compatta",
    editorResolutionLabel: "Risoluzione",
    editorResolutionAuto: "Auto (massima)",
    editorResolutionFirst: "Come la prima clip",
    editorFitLabel: "Adattamento proporzioni",
    editorFitContain: "Adatta (bande nere)",
    editorFitCover: "Riempi (ritaglio centrale)",
    editorIncludeAudio: "Includi tracce audio",
    editorExportBtn: "Elabora ed Esporta",
    editorRendering: "Elaborazione…",
    editorRenderDone: "Video elaborato con successo!",
    editorRenderCancelled: "Elaborazione annullata.",
    editorOpenInOutputs: "Vedi in Output",
    editorExportToFolder: "Esporta in cartella…",
    editorRevealFile: "Mostra nella cartella",
    editorDuplicateSegment: "Duplica segmento",
    editorMoveLeft: "Sposta prima",
    editorMoveRight: "Sposta dopo",
    editorRemoveSource: "Rimuovi dalle sorgenti",
    editorNoAudioTrack: "Senza audio",
    libraryEditVideos: "Taglia / Unisci ({0})",
    libraryEditVideo: "Taglia / Modifica video",
    libraryEditVideosTooltip: "Apri i video selezionati nell'Editor Video",
    editorModeTrimClip: "Taglia Clip",
    editorModeSequencePreview: "Anteprima Montaggio",
    editorPreviewSequenceBtn: "Anteprima Sequenza",
    editorSequenceSegmentCounter: "Segmento {0} / {1}",
    editorSequenceLoop: "Loop sequenza",
    editorSequenceRestart: "Ricomincia",
    editorSequencePrev: "Segmento precedente",
    editorSequenceNext: "Segmento successivo",
    editorDragToReorder: "Trascina per riordinare",
    editorEditSegmentCut: "Modifica taglio",
    editorSaveProject: "Salva Progetto",
    editorSaveProjectTitle: "Salva progetto Editor Video",
    editorProjectNamePlaceholder: "Nome progetto…",
    editorProjectSaved: "Progetto salvato",
    editorOpenProject: "Apri Progetto",
    editorExportProjectFile: "Esporta .fhproj.json",
    editorImportProjectFile: "Importa .fhproj.json",
    editorAutosaveBanner: "È disponibile una sessione salvata automaticamente ({0} segmento/i · {1}).",
    editorAutosaveRestored: "Ripristina salvataggio automatico",
    editorAutosaveSavedAt: "Salvato auto",
    editorProjectsTabDrafts: "Bozze salvate ({0})",
    editorProjectsTabOutputs: "Video esportati (.fhproj.json) ({0})",
    editorProjectsEmptyDrafts: "Nessuna bozza salvata.",
    editorProjectsEmptyOutputs: "Nessun video esportato con file .fhproj.json trovato.",
    editorProjectsAutosaveLabel: "Ultimo salvataggio automatico",
    editorProjectsMissingBadge: "{0} clip mancante/i",
    editorProjectsMissingWarning: "Alcune clip originali di questo progetto non sono più in Output e sono state saltate: {0}",
    editorRestoreFromMeta: "Ripristina progetto nell'Editor",
    editorDownloadProjectFile: "Scarica .fhproj.json",
    editorProjectFileSavedHint: "File progetto salvato: {0}",
    editorConfirmRestoreTitle: "L'Editor ha già un progetto aperto",
    editorConfirmRestoreBody: "Caricare '{0}' ({1} segmento/i · {2}) sostituendo il progetto attuale o accodandolo alla sequenza?",
    editorConfirmReplace: "Sostituisci progetto attuale",
    editorConfirmAppend: "Accoda alla sequenza",
    editorProjectDeleteConfirm: "Eliminare il progetto salvato '{0}'?",
    editorImportInvalidFile: "Impossibile importare il file: .fhproj.json non valido.",
    editorUndo: "Annulla (Ctrl+Z)",
    editorRedo: "Ripeti (Ctrl+Y)",
    editorSegmentEffectsTitle: "Effetti Segmento #{0}",
    editorEffectsBtn: "Velocità, Direzione & Audio",
    editorResetEffects: "Ripristina effetti",
    editorSpeedLabel: "Velocità",
    editorDirectionLabel: "Direzione",
    editorDirNormal: "Normale",
    editorDirReverse: "Invertito",
    editorDirBoomerang: "Boomerang",
    editorReverseLimitHint: "Max {0}s per Invertito / Boomerang",
    editorVolumeLabel: "Volume",
    editorFadeInLabel: "Fade In",
    editorFadeOutLabel: "Fade Out",
    editorTransitionLabel: "Transizione",
    editorTransNone: "Taglio (Nessuna)",
    editorTransFade: "Crossfade",
    editorTransFadeBlack: "Dissolvenza Nero",
    editorTransWipeLeft: "Tendina Sinistra",
    editorTransWipeRight: "Tendina Destra",
    editorTransSlideLeft: "Scorri Sinistra",
    editorTransDissolve: "Dissolvi",
    editorTransitionDuration: "Durata",
    editorTransitionClamped: "Durata effettiva limitata a {0}s",
    editorApplyTransitionAll: "Applica a tutti i tagli",
    editorPreviewReverseNotice: "Invertito / Boomerang riprodotto in avanti nell'anteprima — applicato al render",
    editorPreviewVolBoostNotice: "Amplificazione volume >100% applicata al render",
    editorBadgeFade: "Fade",
    editorJumpLastFrame: "Vai all'ultimo fotogramma (Fine)",
    editorCaptureFrame: "Cattura Frame",
    editorCaptureSaveFrames: "Salva PNG in Output (frames/)",
    editorCaptureUseWorkflow: "Usa come Input nel Workflow",
    editorCaptureCopy: "Copia Frame negli Appunti",
    editorCaptureDownload: "Scarica PNG",
    editorFrameSavedToast: "Frame salvato in Output: {0}",
    editorFrameCopiedToast: "Frame copiato negli appunti",
    editorFrameCopyFailed: "Impossibile copiare il frame negli appunti",
    editorSplitAtPlayhead: "Dividi",
    editorSplitHint: "Dividi segmento al cursore attuale",
    editorSplitToast: "Diviso a {0}",
    editorUseVideoInWorkflow: "Usa nel Workflow",
    editorNoWorkflowInputSlot: "Il workflow attivo non ha uno slot di input compatibile per questo file.",
    editorWorkflowNoImageSlot: "Il workflow attivo non ha uno slot immagine",
    editorAddImageBtn: "Aggiungi Immagine",
    editorPickImageTitle: "Aggiungi Scheda Immagine da Output",
    editorNoImagesFound: "Nessuna immagine trovata in Output.",
    editorImageDurationLabel: "Durata Scheda (s)",
    editorAddImageToTimeline: "Aggiungi Immagine alla Sequenza",
    editorKenBurnsLabel: "Movimento (Ken Burns)",
    editorKbNone: "Statica",
    editorKbZoomIn: "Zoom Avanti",
    editorKbZoomOut: "Zoom Indietro",
    editorKbPanLeft: "Pan Sinistra",
    editorKbPanRight: "Pan Destra",
    editorTextOverlayLabel: "Testo / Sottotitolo",
    editorTextPlaceholder: "Inserisci testo o titolo…",
    editorTextTop: "Alto",
    editorTextCenter: "Centro",
    editorTextBottom: "Basso",
    editorTextSize: "Dim.",
    editorTextBoxOpacity: "Sfondo",
    editorTextClear: "Cancella testo",
    editorAudioTrackTitle: "Traccia Audio Esterna",
    editorAudioPickOutputs: "Scegli da Output",
    editorAudioUpload: "Carica Audio",
    editorAudioNoFiles: "Nessun file audio trovato in Output.",
    editorAudioDuckingLabel: "Audio Video",
    editorAudioOffsetLabel: "Ritardo (s)",
    editorAudioLoopLabel: "Loop audio",
    editorAudioDisabledGifHint: "L'audio esterno è disabilitato per GIF/WebP.",
    editorHwAccelLabel: "Encoder",
    editorHwAuto: "Auto (GPU se disponibile)",
    editorHwCpu: "CPU (libx264)",
    editorAnimatedNoAudioHint: "GIF e WebP sono immagini animate senza audio.",
    editorImageBadge: "IMG",
    ctxUseAudioInEditor: "Usa come Traccia Audio nell'Editor",
    editorAudioAddedToast: "Traccia audio impostata nell'Editor: {0}",

    librarySortLongest: "Più lunghi",
    librarySortShortest: "Più corti",
    cardInEditor: "Nell'Editor",
    cardAddToEditor: "Aggiungi all'Editor Video",
    cardAlreadyInEditor: "Già nell'Editor Video",
    cardEditableProject: "Progetto .fhproj.json modificabile",
    cardHasAudio: "Contiene audio",
    editorAddedToast: "Aggiunti {0} video all'Editor Video",
    editorOpenNow: "Apri Editor",
    ctxAddToEditor: "Aggiungi all'Editor Video",
    ctxOpenInEditor: "Apri nell'Editor Video",
    ctxCompareWithSelected: "Confronta A/B con selezionato",
    ctxCopyPrompt: "Copia prompt",
    ctxCopyExpandedPrompt: "Copia prompt espanso",
    ctxCopyParams: "Copia parametri (JSON)",
    ctxCopyPath: "Copia percorso file",
    ctxCopyImage: "Copia immagine",
    ctxPathCopied: "Percorso file copiato",
    ctxImageCopied: "Immagine copiata negli appunti",
    ctxFilterWorkflow: "Filtra per questo workflow",
    ctxFilterDay: "Filtra per questo giorno",
    ctxCollections: "Collezioni",
    ctxLoadingMeta: "Caricamento metadati…",
    ctxBatchHeader: "{0} elementi selezionati",
    ctxBatchAddToEditor: "Aggiungi {0} video all'Editor",
    ctxBatchOpenInEditor: "Apri {0} video nell'Editor",
    wildcardsManager: "Gestione Wildcard",
    wildcardsManageBtn: "Gestisci",
    wildcardsSaveSelection: "Salva come wildcard",
    wildcardsSearchPlaceholder: "Cerca chiave…",
    wildcardsSearchContent: "Cerca nei valori",
    wildcardsFilterAll: "Tutte",
    wildcardsFilterCustom: "Custom",
    wildcardsFilterOverrides: "Override",
    wildcardsFilterGarage: "Garage",
    wildcardsFilterWorkflow: "Workflow",
    wildcardsNew: "Nuova",
    wildcardsImport: "Importa",
    wildcardsExport: "Esporta",
    wildcardsInsertPrompt: "Inserisci nel prompt",
    wildcardsCopyToken: "Copia token",
    wildcardsTokenCopied: "Copiato",
    wildcardsCustomizeOverride: "Personalizza (Override)",
    wildcardsCloneCustom: "Clona",
    wildcardsRestoreDefault: "Ripristina default",
    wildcardsRename: "Rinomina",
    wildcardsDelete: "Elimina",
    wildcardsModeVisual: "Visuale",
    wildcardsModeCode: "Codice (YAML/TXT)",
    wildcardsGarageNotice: "Sincronizzata da ComfyUI-Garage (sola lettura). Clicca Personalizza per creare un override utente sicuro.",
    wildcardsOverrideNotice: "Override del default Garage ({0} voci). Ripristinando torni alla versione Garage.",
    wildcardsAddItem: "Aggiungi voce",
    wildcardsPasteList: "Incolla lista",
    wildcardsPastePlaceholder: "Incolla una voce per riga…",
    wildcardsPasteApply: "Aggiungi righe",
    wildcardsDeduplicate: "Deduplica",
    wildcardsSortAZ: "Ordina A–Z",
    wildcardsAiGenerate: "Genera con IA",
    wildcardsFilterItems: "Filtra voci…",
    wildcardsUnsaved: "Modifiche non salvate",
    wildcardsDiscard: "Scarta",
    wildcardsSave: "Salva",
    wildcardsSaved: "Salvato",
    wildcardsPlaygroundTitle: "Playground Live",
    wildcardsPlaygroundTemplate: "Template di test",
    wildcardsPlaygroundCount: "Campioni",
    wildcardsPlaygroundSeed: "Seed (auto)",
    wildcardsPlaygroundReroll: "Estrai",
    wildcardsPlaygroundUnresolved: "Non risolti:",
    wildcardsPlaygroundDirtyHint: "Test della versione salvata — salva per vedere le modifiche",
    wildcardsUsedBy: "Usata da",
    wildcardsUsedByNone: "Nessun riferimento trovato",
    wildcardsNoSelection: "Seleziona una wildcard dall'albero o creane una nuova.",
    wildcardsCreateTitle: "Crea nuova wildcard",
    wildcardsKeyLabel: "Chiave wildcard (es. custom/lighting/neon)",
    wildcardsCreateBtn: "Crea",
    wildcardsConfirmDiscard: "Scartare le modifiche non salvate?",
    wildcardsConfirmDelete: "Eliminare la wildcard utente __{0}__?",
    wildcardsConfirmRestore: "Rimuovere l'override per __{0}__ e ripristinare Garage?",
    wildcardsAiTitle: "Generatore IA Wildcard",
    wildcardsAiPromptPlaceholder: "Descrivi le voci da generare (es. vicoli neon piovosi)…",
    wildcardsAiCount: "Quantità",
    wildcardsAiUseSyntax: "Usa sintassi {a|b}",
    wildcardsAiRun: "Genera",
    wildcardsAiAddSelected: "Aggiungi {0} selezionate",
    wildcardsAiNeedLlm: "Configura un LLM in Impostazioni → Prompt Assist per usare la generazione IA.",
    wildcardsAiOpenSettings: "Apri Impostazioni LLM",
    wildcardsImportTitle: "Importa / Esporta Wildcard",
    wildcardsImportChooseFile: "Scegli file .yaml / .txt",
    wildcardsImportNamespace: "Namespace destinazione",
    wildcardsImportConflict: "In caso di conflitto",
    wildcardsConflictRename: "Rinomina (mantieni entrambi)",
    wildcardsConflictSkip: "Salta esistenti",
    wildcardsConflictOverwrite: "Sovrascrivi",
    wildcardsImportPrefixYaml: "Prefissa le chiavi YAML con il namespace",
    wildcardsImportRun: "Importa",
    wildcardsExportScope: "Ambito",
    wildcardsExportAllUser: "Tutte le wildcard utente",
    wildcardsExportSelectedKey: "Chiave selezionata",
    wildcardsExportFormat: "Formato",
    wildcardsExportDownload: "Scarica file",
    wildcardsExpandAll: "Espandi tutto",
    wildcardsCollapseAll: "Comprimi tutto",
    wildcardsFolderToggleHint: "Clic o doppio clic per espandere/comprimere",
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
    settingsTabComfyCloud: "Comfy Cloud",
    comfyCloudTitle: "Comfy Cloud (cloud.comfy.org)",
    comfyCloudBaseUrl: "URL base",
    comfyCloudBaseUrlHint: "Predeterminado: https://cloud.comfy.org (o URL de un Comfy API Deployment).",
    comfyCloudTestConn: "Probar conexión",
    comfyCloudTesting: "Probando…",
    comfyCloudConnected: "Conectado",
    comfyCloudGetKey: "Administrar claves API de Comfy Cloud",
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

    libraryCompare: "Comparar (A/B)",
    compareTitle: "Comparación A / B",
    compareSideBySide: "Lado a lado",
    compareSplitSlider: "Cortina deslizante",
    compareSwap: "Intercambiar A ↔ B (S)",
    compareOnlyDiffs: "Mostrar solo diferencias",
    compareMetadataDiff: "Diff de metadatos y parámetros",
    compareNoDiffs: "No se encontraron diferencias de metadatos entre A y B.",
    compareField: "Campo",
    comparePlaySync: "Reproducir sincronizados (Espacio)",
    comparePauseSync: "Pausar (Espacio)",
    compareRestartSync: "Reiniciar ambos",
    compareFileSize: "Tamaño",
    compareCreated: "Creado",
    compareWorkflow: "Workflow",
    compareElapsed: "Duración",
    compareCost: "Coste",
    comparePrompt: "Prompt",
    compareExpandedPrompt: "Prompt expandido",
    libraryShowInFolder: "Mostrar en carpeta",
    libraryOpenOutputsFolder: "Abrir carpeta de salidas",
    libraryRename: "Renombrar archivo",
    libraryRenamePlaceholder: "Nuevo nombre…",
    libraryRenameError: "No se pudo renombrar el archivo.",
    libraryExport: "Exportar…",
    exportTitle: "Exportar medios a carpeta",
    exportScope: "Elementos a exportar",
    exportScopeSelected: "Seleccionados ({0})",
    exportScopeFavorites: "Todos los Favoritos ({0})",
    exportScopeCollection: "Colección",
    exportDestLabel: "Carpeta de destino",
    exportDestPlaceholder: "Elige o escribe la ruta de destino…",
    exportBrowse: "Examinar…",
    exportIncludeMeta: "Copiar también archivos .meta.json",
    exportConflictLabel: "Si el archivo ya existe",
    exportConflictSkip: "Omitir existentes",
    exportConflictRename: "Renombrar (_1, _2)",
    exportStart: "Exportar archivos",
    exportRunning: "Exportando…",
    exportDone: "Exportados {0} archivo(s) ({1}){2}.",
    exportOpenDest: "Abrir carpeta",
    storageCleanupPreserveFavorites: "Conservar Favoritos ({0} elementos · {1})",
    storageCleanupPreserveFavoritesHint: "Conserva los archivos favoritos, sus etiquetas/notas/colecciones y el historial de trabajos asociado, eliminando todo lo demás.",
    storageCleanupFavoritesBadge: "{0} favorito(s) protegidos ({1})",
    storageCleanupPreservedDone: " {0} favorito(s) conservados.",
    libraryCleanupPreset: "Limpieza: no fav. +30d",
    libraryExcludeFavoritesChip: "Solo no favoritos",

    modeEditor: "Editor",
    modeStudio: "Studio",
    studioEditMeta: "Editar en Studio (.meta)",
    studioCloneToCustom: "Clonar a Custom",
    studioTabCustom: "Custom",
    studioTabClone: "Clonar RunPod",
    studioTabComfy: "Comfy.org",
    studioTabImport: "Importar JSON",
    studioSave: "Guardar",
    studioSaveAndRun: "Guardar y Abrir",
    studioSync: "Sincronizar de Comfy.org",
    studioDelete: "Eliminar",
    studioDeleteRemoteConfirm: "Eliminar también el workflow remoto en Comfy.org",
    studioNodesTitle: "Nodos del Grafo",
    studioParamsTitle: "Formulario y Parámetros (.meta)",
    studioPreviewTitle: "Vista Previa",
    studioJsonMode: "JSON",
    studioVisualMode: "Visual",
    studioNoSelection: "Selecciona un workflow custom, clona uno de RunPod, descarga de Comfy.org o importa un JSON API.",
    studioDownloadAndEdit: "Descargar y Editar",
    studioImportedBadge: "Importado",
    studioDropJsonHint: "Arrastra un JSON API de ComfyUI aquí o haz clic para elegir",
    studioWidgetLabel: "Control Visual",
    studioRoleLabel: "Rol",
    studioRoleNone: "Ninguno (campo simple)",
    studioRolePrimaryPrompt: "Prompt principal",
    studioRolePromptModifier: "Modificador de prompt",
    studioRoleRandomSeed: "Seed aleatoria (-1)",
    studioRoleEnhancerToggle: "Interruptor de enhancer",
    studioRoleBypassToggle: "Interruptor de bypass",
    studioRoleMediaImage: "Entrada de imagen",
    studioRoleMediaVideo: "Entrada de video",
    studioRoleMediaAudio: "Entrada de audio",
    studioRoleResolutionSplit: "División de resolución",
    studioTargetReadonly: "Target (solo lectura)",
    studioChangeBinding: "Cambiar vínculo…",
    studioKeyDuplicate: "Esta clave ya la usa otro campo.",
    studioKeyIdLabel: "Clave (ID único)",
    studioSectionLabel: "Sección",
    studioSetPrimaryPrompt: "Fijar como Prompt principal",
    studioPrimaryPromptBadge: "Prompt Principal",
    studioSearchOptionsPlaceholder: "Buscar opciones…",
    studioWildcardPrefix: "Prefijo wildcard",
    studioMaxImages: "Máx. imágenes",
    studioParentToggle: "Toggle padre (opcional)",
    studioAdvancedParam: "Avanzado (key / target / cast / splits)",
    studioPrependPrompt: "Anteponer al prompt principal",
    studioCastType: "Convertir valor",
    studioSplits: "Dividir WxH en destinos (separados por coma)",
    studioAddParam: "+ Añadir parámetro",
    studioAddPromptModifier: "Modificador de Prompt (Estilo / Cámara)",
    studioAddResolutionSplit: "Selector de Resolución (split WxH)",
    studioAddCustomParam: "Parámetro Personalizado",
    studioBypassGroups: "Grupos Bypass (toggles opcionales)",
    studioAddBypassGroup: "Añadir grupo",
    studioCreateBypassToggle: "Añadir toggle",
    studioMoreWorkflowMeta: "Más opciones (tags, orden, endpoint)",
    studioDragToReorder: "Arrastrar para reordenar",
    studioStandardKeys: "Claves estándar",
    studioValidate: "Validar",
    studioValidationPassed: "Workflow válido — no se encontraron problemas",
    studioValidationErrors: "errores",
    studioValidationWarnings: "advertencias",
    studioValidationInfos: "sugerencias",
    studioAutoFix: "Corregir",
    studioAutoFixAll: "Corregir todo",
    studioJumpToCard: "Ir al campo",
    studioSaveAnyway: "Guardar de todos modos",
    studioReviewIssues: "Revisar y corregir",
    studioSaveValidationTitle: "Problemas encontrados antes de guardar",
    studioSeedRandomHint: "Usa -1 para un seed aleatorio en cada ejecución",
    editorTitle: "Editor de Video",
    editorSources: "Clips seleccionados",
    editorAddFromOutputs: "Añadir desde Salidas",
    editorAddAllFull: "Añadir todos a la línea",
    editorEmptyTitle: "No hay videos en el editor",
    editorEmptyHint: "Selecciona uno o más videos en Salidas (selección múltiple o inspector) para recortarlos y unirlos aquí.",
    editorGoToOutputs: "Explorar Salidas",
    editorTrimIn: "Inicio",
    editorTrimOut: "Fin",
    editorSetIn: "Marcar Inicio (I)",
    editorSetOut: "Marcar Fin (O)",
    editorResetTrim: "Restablecer corte",
    editorPlaySelection: "Repetir selección",
    editorStepBack: "Retroceder 1 cuadro (←)",
    editorStepForward: "Avanzar 1 cuadro (→)",
    editorSelectedDuration: "Selección",
    editorAddCutToTimeline: "Añadir corte a la secuencia",
    editorAddFullToTimeline: "Añadir completo",
    editorUpdateSegment: "Actualizar segmento",
    editorCancelEditSegment: "Cancelar edición",
    editorMuteSegment: "Silenciar audio",
    editorTimelineTitle: "Secuencia de unión",
    editorTimelineEmpty: "Previsualiza un clip arriba, marca Inicio / Fin (opcional) y añade segmentos.",
    editorTimelineTotal: "{0} segmento(s) · Total {1}",
    editorClearTimeline: "Limpiar secuencia",
    editorExportTitle: "Exportar Video",
    editorFilename: "Nombre del archivo",
    editorSaveToOutputs: "Guardar en Salidas",
    editorSubfolder: "Subcarpeta en Salidas",
    editorDownloadFile: "Descargar desde app/navegador",
    editorDestinationRequired: "Activa 'Guardar en Salidas' o 'Descargar' para exportar.",
    editorModeLabel: "Modo de procesamiento",
    editorModeReencode: "Normalizado (preciso al cuadro)",
    editorModeCopy: "Copia directa rápida (si es compatible)",
    editorFormatLabel: "Formato",
    editorQualityLabel: "Calidad",
    editorQualityHigh: "Alta",
    editorQualityBalanced: "Equilibrada",
    editorQualityCompact: "Compacta",
    editorResolutionLabel: "Resolución",
    editorResolutionAuto: "Auto (máxima)",
    editorResolutionFirst: "Igual al primer clip",
    editorFitLabel: "Ajuste de proporción",
    editorFitContain: "Ajustar (barras negras)",
    editorFitCover: "Rellenar (recorte central)",
    editorIncludeAudio: "Incluir pistas de audio",
    editorExportBtn: "Procesar y Exportar",
    editorRendering: "Procesando…",
    editorRenderDone: "¡Video procesado con éxito!",
    editorRenderCancelled: "Procesamiento cancelado.",
    editorOpenInOutputs: "Ver en Salidas",
    editorExportToFolder: "Exportar a carpeta…",
    editorRevealFile: "Mostrar en carpeta",
    editorDuplicateSegment: "Duplicar segmento",
    editorMoveLeft: "Mover antes",
    editorMoveRight: "Mover después",
    editorRemoveSource: "Quitar de fuentes",
    editorNoAudioTrack: "Sin audio",
    libraryEditVideos: "Cortar / Unir ({0})",
    libraryEditVideo: "Cortar / Editar video",
    libraryEditVideosTooltip: "Abrir los videos seleccionados en el Editor de Video",
    editorModeTrimClip: "Recortar Clip",
    editorModeSequencePreview: "Vista Previa Montada",
    editorPreviewSequenceBtn: "Previsualizar Secuencia",
    editorSequenceSegmentCounter: "Segmento {0} / {1}",
    editorSequenceLoop: "Repetir secuencia",
    editorSequenceRestart: "Reiniciar",
    editorSequencePrev: "Segmento anterior",
    editorSequenceNext: "Segmento siguiente",
    editorDragToReorder: "Arrastra para reordenar",
    editorEditSegmentCut: "Editar corte",
    editorSaveProject: "Guardar Proyecto",
    editorSaveProjectTitle: "Guardar proyecto del Editor",
    editorProjectNamePlaceholder: "Nombre del proyecto…",
    editorProjectSaved: "Proyecto guardado",
    editorOpenProject: "Abrir Proyecto",
    editorExportProjectFile: "Exportar .fhproj.json",
    editorImportProjectFile: "Importar .fhproj.json",
    editorAutosaveBanner: "Hay una sesión autoguardada disponible ({0} segmento(s) · {1}).",
    editorAutosaveRestored: "Restaurar autoguardado",
    editorAutosaveSavedAt: "Autoguardado",
    editorProjectsTabDrafts: "Borradores guardados ({0})",
    editorProjectsTabOutputs: "Videos exportados (.fhproj.json) ({0})",
    editorProjectsEmptyDrafts: "No hay borradores guardados todavía.",
    editorProjectsEmptyOutputs: "No se encontraron videos exportados con archivo .fhproj.json.",
    editorProjectsAutosaveLabel: "Último autoguardado",
    editorProjectsMissingBadge: "{0} clip(s) faltante(s)",
    editorProjectsMissingWarning: "Faltan algunos clips originales de este proyecto en Salidas y se omitieron: {0}",
    editorRestoreFromMeta: "Restaurar proyecto en el Editor",
    editorDownloadProjectFile: "Descargar .fhproj.json",
    editorProjectFileSavedHint: "Archivo de proyecto guardado: {0}",
    editorConfirmRestoreTitle: "El Editor ya tiene un proyecto abierto",
    editorConfirmRestoreBody: "¿Cargar '{0}' ({1} segmento(s) · {2}) reemplazando el proyecto actual o añadiéndolo a la secuencia?",
    editorConfirmReplace: "Reemplazar proyecto actual",
    editorConfirmAppend: "Añadir a la secuencia",
    editorProjectDeleteConfirm: "¿Eliminar el proyecto guardado '{0}'?",
    editorImportInvalidFile: "No se pudo importar el proyecto: archivo .fhproj.json no válido.",
    editorUndo: "Deshacer (Ctrl+Z)",
    editorRedo: "Rehacer (Ctrl+Y)",
    editorSegmentEffectsTitle: "Efectos del Segmento #{0}",
    editorEffectsBtn: "Velocidad, Dirección y Audio",
    editorResetEffects: "Restablecer efectos",
    editorSpeedLabel: "Velocidad",
    editorDirectionLabel: "Dirección",
    editorDirNormal: "Normal",
    editorDirReverse: "Reversa",
    editorDirBoomerang: "Boomerang",
    editorReverseLimitHint: "Máx. {0}s para Reversa / Boomerang",
    editorVolumeLabel: "Volumen",
    editorFadeInLabel: "Fade In",
    editorFadeOutLabel: "Fade Out",
    editorTransitionLabel: "Transición",
    editorTransNone: "Corte (Ninguna)",
    editorTransFade: "Crossfade",
    editorTransFadeBlack: "Fundido a Negro",
    editorTransWipeLeft: "Barrido Izquierda",
    editorTransWipeRight: "Barrido Derecha",
    editorTransSlideLeft: "Deslizar Izquierda",
    editorTransDissolve: "Disolver",
    editorTransitionDuration: "Duración",
    editorTransitionClamped: "Duración efectiva ajustada a {0}s",
    editorApplyTransitionAll: "Aplicar a todos los cortes",
    editorPreviewReverseNotice: "Reversa / Boomerang se reproduce hacia adelante en la vista previa — se aplica al renderizar",
    editorPreviewVolBoostNotice: "Aumento de volumen >100% aplicado al renderizar",
    editorBadgeFade: "Fade",
    editorJumpLastFrame: "Ir al último fotograma (Fin)",
    editorCaptureFrame: "Capturar Frame",
    editorCaptureSaveFrames: "Guardar PNG en Salidas (frames/)",
    editorCaptureUseWorkflow: "Usar como Entrada del Workflow",
    editorCaptureCopy: "Copiar Frame al Portapapeles",
    editorCaptureDownload: "Descargar PNG",
    editorFrameSavedToast: "Frame guardado en Salidas: {0}",
    editorFrameCopiedToast: "Frame copiado al portapapeles",
    editorFrameCopyFailed: "No se pudo copiar el frame al portapapeles",
    editorSplitAtPlayhead: "Dividir",
    editorSplitHint: "Dividir segmento en el cabezal actual",
    editorSplitToast: "Dividido en {0}",
    editorUseVideoInWorkflow: "Usar en Workflow",
    editorNoWorkflowInputSlot: "El workflow activo no tiene una entrada compatible para este archivo.",
    editorWorkflowNoImageSlot: "El workflow activo no tiene entrada de imagen",
    editorAddImageBtn: "Añadir Imagen",
    editorPickImageTitle: "Añadir Tarjeta de Imagen desde Salidas",
    editorNoImagesFound: "No se encontraron imágenes en Salidas.",
    editorImageDurationLabel: "Duración (s)",
    editorAddImageToTimeline: "Añadir Imagen a la Secuencia",
    editorKenBurnsLabel: "Movimiento (Ken Burns)",
    editorKbNone: "Estática",
    editorKbZoomIn: "Acercar (Zoom In)",
    editorKbZoomOut: "Alejar (Zoom Out)",
    editorKbPanLeft: "Paneo Izquierda",
    editorKbPanRight: "Paneo Derecha",
    editorTextOverlayLabel: "Texto / Subtítulo",
    editorTextPlaceholder: "Escribe el subtítulo o título…",
    editorTextTop: "Arriba",
    editorTextCenter: "Centro",
    editorTextBottom: "Abajo",
    editorTextSize: "Tamaño",
    editorTextBoxOpacity: "Fondo",
    editorTextClear: "Borrar texto",
    editorAudioTrackTitle: "Pista de Audio Externa",
    editorAudioPickOutputs: "Elegir de Salidas",
    editorAudioUpload: "Subir Audio",
    editorAudioNoFiles: "No se encontraron archivos de audio en Salidas.",
    editorAudioDuckingLabel: "Audio Video",
    editorAudioOffsetLabel: "Inicio (s)",
    editorAudioLoopLabel: "Repetir audio",
    editorAudioDisabledGifHint: "El audio externo está desactivado para GIF/WebP.",
    editorHwAccelLabel: "Codificador",
    editorHwAuto: "Auto (GPU si disponible)",
    editorHwCpu: "CPU (libx264)",
    editorAnimatedNoAudioHint: "GIF y WebP son formatos animados sin audio.",
    editorImageBadge: "IMG",
    ctxUseAudioInEditor: "Usar como Pista de Audio en Editor",
    editorAudioAddedToast: "Pista de audio aplicada en el Editor: {0}",

    librarySortLongest: "Mayor duración",
    librarySortShortest: "Menor duración",
    cardInEditor: "En el Editor",
    cardAddToEditor: "Añadir al Editor de Vídeo",
    cardAlreadyInEditor: "Ya en el Editor de Vídeo",
    cardEditableProject: "Proyecto .fhproj.json editable",
    cardHasAudio: "Contiene audio",
    editorAddedToast: "Añadidos {0} vídeo(s) al Editor de Vídeo",
    editorOpenNow: "Abrir Editor",
    ctxAddToEditor: "Añadir al Editor de Vídeo",
    ctxOpenInEditor: "Abrir en el Editor de Vídeo",
    ctxCompareWithSelected: "Comparar A/B con seleccionado",
    ctxCopyPrompt: "Copiar prompt",
    ctxCopyExpandedPrompt: "Copiar prompt expandido",
    ctxCopyParams: "Copiar parámetros (JSON)",
    ctxCopyPath: "Copiar ruta del archivo",
    ctxCopyImage: "Copiar imagen",
    ctxPathCopied: "Ruta copiada al portapapeles",
    ctxImageCopied: "Imagen copiada al portapapeles",
    ctxFilterWorkflow: "Filtrar por este workflow",
    ctxFilterDay: "Filtrar por este día",
    ctxCollections: "Colecciones",
    ctxLoadingMeta: "Cargando metadatos…",
    ctxBatchHeader: "{0} elementos seleccionados",
    ctxBatchAddToEditor: "Añadir {0} vídeo(s) al Editor",
    ctxBatchOpenInEditor: "Abrir {0} vídeo(s) en el Editor",
    wildcardsManager: "Gestor de Wildcards",
    wildcardsManageBtn: "Gestionar",
    wildcardsSaveSelection: "Guardar como wildcard",
    wildcardsSearchPlaceholder: "Buscar clave…",
    wildcardsSearchContent: "Buscar en valores",
    wildcardsFilterAll: "Todas",
    wildcardsFilterCustom: "Propias",
    wildcardsFilterOverrides: "Overrides",
    wildcardsFilterGarage: "Garage",
    wildcardsFilterWorkflow: "Workflow",
    wildcardsNew: "Nueva",
    wildcardsImport: "Importar",
    wildcardsExport: "Exportar",
    wildcardsInsertPrompt: "Insertar en prompt",
    wildcardsCopyToken: "Copiar token",
    wildcardsTokenCopied: "Copiado",
    wildcardsCustomizeOverride: "Personalizar (Override)",
    wildcardsCloneCustom: "Clonar",
    wildcardsRestoreDefault: "Restaurar Garage",
    wildcardsRename: "Renombrar",
    wildcardsDelete: "Eliminar",
    wildcardsModeVisual: "Visual",
    wildcardsModeCode: "Código (YAML/TXT)",
    wildcardsGarageNotice: "Sincronizada desde ComfyUI-Garage (solo lectura). Pulsa Personalizar para crear un override seguro.",
    wildcardsOverrideNotice: "Sobrescribiendo Garage ({0} elementos). Restaurar elimina tu override y vuelve al valor de Garage.",
    wildcardsAddItem: "Añadir elemento",
    wildcardsPasteList: "Pegar lista",
    wildcardsPastePlaceholder: "Pega un elemento por línea…",
    wildcardsPasteApply: "Añadir líneas",
    wildcardsDeduplicate: "Deduplicar",
    wildcardsSortAZ: "Ordenar A–Z",
    wildcardsAiGenerate: "Generar con IA",
    wildcardsFilterItems: "Filtrar elementos…",
    wildcardsUnsaved: "Cambios sin guardar",
    wildcardsDiscard: "Descartar",
    wildcardsSave: "Guardar",
    wildcardsSaved: "Guardado",
    wildcardsPlaygroundTitle: "Playground en vivo",
    wildcardsPlaygroundTemplate: "Plantilla de prueba",
    wildcardsPlaygroundCount: "Muestras",
    wildcardsPlaygroundSeed: "Seed (auto)",
    wildcardsPlaygroundReroll: "Probar",
    wildcardsPlaygroundUnresolved: "Sin resolver:",
    wildcardsPlaygroundDirtyHint: "Probando versión guardada — guarda los cambios para previsualizarlos",
    wildcardsUsedBy: "Usado por",
    wildcardsUsedByNone: "Sin referencias encontradas",
    wildcardsNoSelection: "Selecciona un wildcard del árbol o crea uno nuevo.",
    wildcardsCreateTitle: "Crear nuevo wildcard",
    wildcardsKeyLabel: "Clave del wildcard (ej. custom/lighting/neon)",
    wildcardsCreateBtn: "Crear",
    wildcardsConfirmDiscard: "¿Descartar cambios sin guardar?",
    wildcardsConfirmDelete: "¿Eliminar wildcard propio __{0}__?",
    wildcardsConfirmRestore: "¿Eliminar tu override de __{0}__ y restaurar Garage?",
    wildcardsAiTitle: "Generador IA de Wildcards",
    wildcardsAiPromptPlaceholder: "Describe qué entradas generar (ej. callejones neón nocturnos)…",
    wildcardsAiCount: "Cantidad",
    wildcardsAiUseSyntax: "Usar sintaxis {a|b}",
    wildcardsAiRun: "Generar",
    wildcardsAiAddSelected: "Añadir {0} seleccionados",
    wildcardsAiNeedLlm: "Configura un LLM en Ajustes → Prompt Assist para usar la generación por IA.",
    wildcardsAiOpenSettings: "Abrir Ajustes LLM",
    wildcardsImportTitle: "Importar / Exportar Wildcards",
    wildcardsImportChooseFile: "Elegir archivo .yaml / .txt",
    wildcardsImportNamespace: "Namespace destino",
    wildcardsImportConflict: "En conflicto de clave",
    wildcardsConflictRename: "Renombrar (mantener ambos)",
    wildcardsConflictSkip: "Omitir existentes",
    wildcardsConflictOverwrite: "Sobrescribir",
    wildcardsImportPrefixYaml: "Prefijar claves YAML con el namespace",
    wildcardsImportRun: "Importar",
    wildcardsExportScope: "Alcance",
    wildcardsExportAllUser: "Todos los wildcards propios",
    wildcardsExportSelectedKey: "Clave seleccionada",
    wildcardsExportFormat: "Formato",
    wildcardsExportDownload: "Descargar archivo",
    wildcardsExpandAll: "Expandir todo",
    wildcardsCollapseAll: "Contraer todo",
    wildcardsFolderToggleHint: "Clic o doble clic para expandir/contraer",
  },

  pt: {
    appName: "ForgeHub",
    tagline: "Central de workflows ComfyUI",
    language: "Idioma",

    execute: "Executar",
    outputsTitle: "Saídas",
    hideOutputs: "Ocultar saídas",
    showOutputs: "Mostrar saídas",
    outputsHiddenNotice: "Mídias de saída ocultas",
    filter_all: "Tudo",
    filter_image: "Imagens",
    filter_video: "Vídeos",
    filter_audio: "Áudio",
    promptAssist: "Assistente de prompt",
    settings: "Configurações",
    library: "Biblioteca",
    jobsGenerating: "gerando",
    jobsQueued: "na fila / cold start",
    jobsDownloading: "baixando",
    jobsHistory: "Histórico de jobs",
    jobsActive: "Ativos",
    jobsCancelAll: "Cancelar todos",
    jobsAll: "Todos",
    jobsSuccess: "Sucesso",
    jobsError: "Falha",
    jobsCancelled: "Cancelados",
    jobsSearch: "Buscar prompt, modelo ou erro…",
    jobsEmpty: "Nenhuma execução registrada ainda.",
    importToForm: "Importar para o formulário",
    usePromptOnly: "Usar apenas o prompt",
    openFullHistory: "Abrir histórico completo",
    fileRemoved: "Arquivo removido",
    downloadSize: "Download",
    execTime: "Execução",
    parametersLabel: "Parâmetros",
    missingInputsNotice: "Parâmetros importados, mas alguns arquivos de entrada anteriores não estão mais no disco: {0}",
    workflowMissingNotice: "O workflow '{0}' não está mais disponível no catálogo.",
    resetDefaults: "Restaurar padrões",
    resetDefaultsTitle: "Restaurar os parâmetros deste workflow para os valores padrão",
    stop: "Parar",
    loadingWorkflows: "Carregando workflows…",
    outputsEmpty: "As mídias geradas\naparecerão aqui",

    searchWorkflows: "Buscar workflows…",
    noWorkflows: "Nenhum workflow nesta categoria.",
    favoritesOnly: "Somente favoritos",
    addFavorite: "Adicionar aos favoritos",
    removeFavorite: "Remover dos favoritos",
    noFavoriteWorkflows: "Nenhum workflow favorito ainda.",
    showAllWorkflows: "Mostrar todos os workflows",
    workflowsSection: "Workflows",
    favoritesOnlyDefaultLabel: "Mostrar apenas workflows favoritos por padrão",
    favoritesOnlyDefaultHint: "Define o estado inicial da caixa 'Somente favoritos' na barra lateral esquerda ao abrir o ForgeHub.",
    categories: { agent: "Agente", video: "Vídeo", image: "Imagem", audio: "Áudio", other: "Outro" },

    secPrompt: "Prompt",
    secEnhancer: "Aprimorador (QwenVL)",
    secGeneration: "Geração",
    secPost: "Pós-processamento",
    secParameters: "Parâmetros",
    enhancerBadge: "o prompt passa pelo QwenVL-Mod",
    enhancerBadgeLlm: "o prompt passa pelo Assistente de Prompt (LLM)",
    enhancerModeOff: "Desligado",
    enhancerModeQwenvl: "QwenVL (Worker)",
    enhancerModeLlm: "Assistente de Prompt (LLM)",
    enhancerModeLlmUnavailable: "Configure um LLM em Configurações → Assistente de Prompt para habilitar",
    enhancerPreviewBtn: "Aprimorar",
    enhancerPreviewing: "Aprimorando…",
    enhancerDefaultEngine: "Motor padrão do aprimorador",
    enhancerDefaultEngineHint: "Escolha se os workflows com aprimorador usam por padrão o QwenVL no worker ou o Assistente de Prompt (LLM).",
    enhancerSendImages: "Enviar imagens de referência para o LLM (Visão)",
    enhancerSendImagesHint: "Anexa imagens de entrada ao aprimorar prompts I2V/Edit; usa apenas texto se o modelo não suportar visão.",
    history: "Histórico",
    historyLoading: "Carregando…",
    historyEmpty: "Nenhum prompt incorporado nas saídas ainda",
    noPrompt: "(sem prompt)",
    promptTrace: "Rastreamento do prompt",
    traceFills: "preenche após a geração",
    traceBody: "Prompts expandidos por wildcards e pelo QwenVL aparecem aqui.",
    uploadVideo: "Enviar vídeo",
    changeVideo: "Alterar",
    uploadAudio: "Enviar áudio",
    changeAudio: "Alterar",
    noParams: "Nenhum parâmetro declarado no .meta.json deste workflow.",

    selectMultiple: "Selecionar vários",
    exitSelection: "Sair da seleção",
    selectAll: "Selecionar tudo",
    deselectAll: "Desmarcar tudo",
    download: "Baixar",
    cancel: "Cancelar",
    delete: "Excluir",
    deleting: "Excluindo…",
    useAsInput: "Usar como imagem de entrada",
    outputsEmptyLib: "As saídas geradas aparecerão aqui.",
    previous: "Anterior (←)",
    next: "Próximo (→)",
    capturing: "Capturando…",
    setCurrentFrame: "Definir quadro atual",
    setLastFrame: "Usar último quadro como referência",
    useAsRef: "Usar como referência",
    openViewer: "Abrir visualizador",
    generationDetails: "Detalhes da geração",
    toggleDetails: "Alternar detalhes (I)",
    copy: "Copiar",
    copied: "Copiado",
    promptApplied: "Prompt aplicado",
    noJobMetadata: "Nenhum histórico de geração encontrado para este arquivo.",
    embeddedMetaBadge: "Metadados do arquivo",
    inputsUsed: "Entradas utilizadas",
    jobOutputs: "Saídas deste job",
    openInHistory: "Abrir no histórico",
    removeFromHistory: "Remover do histórico",
    removeFromHistoryConfirm: "Remover este registro de job do histórico? O arquivo de mídia no disco será mantido.",
    promptLabel: "Prompt",
    expandedPromptLabel: "Prompt expandido",
    fileSizeLabel: "Tamanho do arquivo",
    createdAtLabel: "Criado em",
    galleryModeLabel: "Galeria de saídas",
    galleryModeContinuous: "Lista contínua",
    galleryModePaged: "Paginada",
    galleryPageSize: "Itens por página",
    loadMore: "Carregar mais ({0} restantes)",
    loadingMore: "Carregando…",
    pageOf: "Página {0} / {1}",
    prevPage: "Ant.",
    nextPage: "Próx.",
    repeatCountTitle: "Número de repetições (1–500)",
    batchLabel: "Lote",
    batchStopRemaining: "Parar pendentes",
    batchStopRemainingTitle: "Impedir o envio das execuções restantes (jobs em andamento continuarão salvo cancelamento individual)",
    batchSettingsLabel: "Execução em lote",
    batchConcurrencyLabel: "Máx. de jobs simultâneos",
    batchConfirmLabel: "Confirmar lote a partir de",
    batchConfirmHint: "0 = nunca perguntar",
    batchConfirmPrompt: "Enfileirar {0} execuções de \"{1}\"? (As execuções pendentes podem ser interrompidas a qualquer momento.)",

    runpodServerless: "RunPod (Serverless / Pod)",
    apiKey: "Chave de API",
    apiKeySet: "(definida — vazio = manter)",
    getApiKey: "Obter sua chave de API →",
    endpointId: "Endpoint ID ou URL do Pod",
    detect: "Detectar da conta",
    detecting: "Detectando…",
    noEndpoints: "Nenhum endpoint encontrado nesta conta",
    pickEndpoint: "— escolha um endpoint —",
    chatLlm: "Chat (LLM)",
    service: "Serviço",
    openaiCompat: "Endpoint compatível com OpenAI",
    selectModel: "— selecione um modelo —",
    customModel: "Personalizado (digitar manualmente)",
    saveKeyHint: "Salve a chave de API abaixo para listar os modelos.",
    runpodKeyHint: "Usa a chave de API do RunPod acima — a cobrança é por token na sua conta RunPod.",
    s3Section: "Armazenamento de saídas (S3)",
    s3Hint: "Necessário para baixar vídeos grandes — eles são enviados ao network volume do endpoint. Crie as credenciais no console do RunPod.",
    s3AccessId: "S3 Access ID",
    s3AccessSecret: "S3 Access Secret",
    s3Volume: "ID do Network Volume",
    s3Datacenter: "Datacenter",
    s3Detect: "Detectar do endpoint",
    s3Detecting: "Detectando…",
    s3AutoFilled: "Preenchido automaticamente de {0}",
    s3NoVolume: "Nenhum network volume anexado a este endpoint",
    s3EndpointNotFound: "Endpoint não encontrado nesta conta RunPod",
    save: "Salvar",
    saving: "Salvando…",
    close: "Fechar",
    settingsGroupLocal: "ForgeHub (Local)",
    settingsGroupRemote: "Remoto e Integrações",
    settingsTabLocal: "Visual e Interface",
    settingsTabStorage: "Armazenamento e Dados",
    settingsTabRunpod: "RunPod e S3",
    settingsTabComfyCloud: "Comfy Cloud",
    comfyCloudTitle: "Comfy Cloud (cloud.comfy.org)",
    comfyCloudBaseUrl: "URL base",
    comfyCloudBaseUrlHint: "Padrão: https://cloud.comfy.org (ou URL de um Comfy API Deployment).",
    comfyCloudTestConn: "Testar conexão",
    comfyCloudTesting: "Testando…",
    comfyCloudConnected: "Conectado",
    comfyCloudGetKey: "Gerenciar chaves API do Comfy Cloud",
    settingsTabLlm: "Assistente de Prompt (LLM)",
    settingsUnsavedChanges: "Alterações remotas/backend não salvas",
    settingsLocalAutoSaved: "Preferências locais são aplicadas automaticamente",
    settingsStatusConfigured: "Configurado",
    settingsStatusKeyMissing: "Chave de API necessária",
    batchConfirmSection: "Confirmação de segurança de lote",
    appUpdatesSection: "Aplicativo",
    runpodConcurrencySection: "Concorrência de jobs e workers RunPod",
    runpodModeServerless: "Serverless",
    runpodModePod: "Pod (fila sequencial)",
    runpodRemoteWorkersLabel: "Máx. de workers remotos",
    runpodRemoteWorkersBadge: "Máx. {0} worker(s)",
    runpodCheckEndpoint: "Atualizar do RunPod",
    runpodMatchRemote: "Igualar ao RunPod ({0})",
    runpodSetToOne: "Definir como 1",
    runpodPodConcurrencyHint: "Pods executam o ComfyUI sequencialmente (1 job por vez). Manter a concorrência local em 1 evita longas filas remotas.",
    runpodAboveRemoteHint: "A concorrência local ({0}) excede o máximo atual de workers do endpoint ({1}). Jobs extras aguardarão na fila do RunPod salvo se aumentar o limite abaixo.",
    runpodHighConcurrencyHint: "Alta concorrência pode iniciar vários workers de GPU simultaneamente e multiplicar custos de uso/cold-start.",
    runpodRemoteScaleTitle: "Atualizar máx. de workers Serverless no RunPod",
    runpodRemoteScaleHint: "Atualiza diretamente workers.max no endpoint Serverless do RunPod (1–50). Afeta todos os clientes que usam este endpoint.",
    runpodSyncLocalCheckbox: "Também definir o máximo local de jobs simultâneos do ForgeHub para este valor",
    runpodApplyRemoteWorkers: "Aplicar ao RunPod",
    runpodApplyingRemoteWorkers: "Atualizando…",
    runpodApplyRemoteConfirm: "Atualizar o endpoint Serverless '{0}' do RunPod para permitir até {1} worker(s) simultâneo(s)? Isso altera sua configuração remota no RunPod e pode aumentar os custos de GPU em lotes.",
    runpodApplyRemoteDone: "Endpoint Serverless do RunPod atualizado para no máximo {0} worker(s).",
    dataDirSection: "Pasta de armazenamento de dados",
    dataDirActive: "Pasta ativa",
    dataDirInputLabel: "Caminho da pasta",
    dataDirPlaceholder: "Deixe vazio ou clique em Procurar para escolher uma pasta",
    dataDirBrowse: "Procurar…",
    dataDirApply: "Aplicar",
    dataDirApplying: "Aplicando…",
    dataDirResetDefault: "Restaurar padrão",
    dataDirCopySettings: "Copiar configurações atuais se a pasta de destino não tiver",
    dataDirCopySettingsHint: "Um settings.json existente na pasta de destino nunca é sobrescrito.",
    dataDirChangedNotice: "Pasta de dados atualizada imediatamente.",
    dataDirSourceDefault: "Padrão",
    dataDirSourceCustom: "Personalizada",
    dataDirSourceCli: "CLI --data-dir",
    dataDirSourceEnv: "Ambiente",
    dataDirSourceFallback: "Fallback",
    dataDirCliHint: "Esta sessão iniciou com --data-dir. Aplicar uma nova pasta aqui atualiza a sessão ativa imediatamente e a salva como padrão.",
    dataDirFallbackBanner: "A pasta configurada '{0}' está indisponível — usando fallback '{1}'.",
    dataDirFallbackReason: "Motivo: {0}",
    dataDirOpenSettings: "Abrir configurações",
    storageCleanupButton: "Limpar dados gerados…",
    storageCleanupTitle: "Limpar dados gerados e redefinir histórico",
    storageCleanupWarning: "Ação irreversível: mídias geradas, entradas enviadas, miniaturas, histórico de prompts/jobs e rascunhos salvos nesta pasta serão excluídos permanentemente sem possibilidade de recuperação.",
    storageCleanupBaseDir: "Pasta base a ser limpa",
    storageCleanupLoading: "Calculando arquivos e espaço…",
    storageCleanupOutputs: "Saídas (imagens, vídeos, áudio)",
    storageCleanupUploads: "Mídias de entrada enviadas",
    storageCleanupThumbs: "Cache de miniaturas",
    storageCleanupDatabase: "Banco de gerações e prompts (jobs.db)",
    storageCleanupDatabaseDetail: "{0} jobs, {1} lotes",
    storageCleanupSettings: "Configurações salvas (settings.json — tokens de API, S3, LLM)",
    storageCleanupTotal: "Total a excluir permanentemente",
    storageCleanupPreservedHint: "Workflows sincronizados e wildcards são preservados. Rascunhos do navegador (localStorage) também serão limpos.",
    storageCleanupKeepSettings: "Manter Token da API, S3, LLM e outras configurações",
    storageCleanupKeepSettingsHint: "Desmarque para limpar também credenciais e configurações em settings.json.",
    storageCleanupActiveBlocked: "Não é possível limpar enquanto houver jobs ou lotes ativos. Aguarde a conclusão ou cancele-os primeiro.",
    storageCleanupConfirmLabel: "Digite YES (em maiúsculas) para confirmar a exclusão permanente:",
    storageCleanupConfirmPlaceholder: "YES",
    storageCleanupConfirmButton: "Excluir permanentemente",
    storageCleanupRunning: "Excluindo…",
    storageCleanupDone: "{0} arquivo(s) limpo(s) ({1}) e banco de gerações redefinido.",
    storageCleanupSkipped: "{0} arquivo(s) não puderam ser removidos (possivelmente em uso).",
    storageCleanupFilesCount: "{0} arquivos",
    updateAvailable: "ForgeHub v{0} disponível",
    updateDownload: "Baixar",
    updateDetails: "Novidades",
    updateCheck: "Verificar atualizações",
    updateUpToDate: "v{0} — atualizado",
    updateNoReleases: "v{0} — sem versões publicadas",
    updateFailed: "Falha ao verificar atualizações",

    promptPlaceholder: "Prompt — digite __ para wildcards (ex.: __pmp/act*__)",
    browseOptions: "Explorar opções",
    typePlaceholder: "Digite…",
    send: "Enviar",

    backendUrl: "URL do Backend",
    backendUrlHint: "Deixe vazio = mesma origem (GUI servida pelo backend)",
    chatModel: "Modelo de chat",
    backendGguf: "GGUF (local)",
    backendHf: "HF Transformers",
    model: "Modelo",
    maxTokens: "Máx. de tokens",
    temperature: "Temperatura",
    enableThinking: "Habilitar raciocínio",
    noWorkflowSelected: "Nenhum workflow selecionado",
    welcomeTitle: "Olá, eu sou o ForgeHub",
    welcomeBody: "Selecione um workflow e me diga o que fazer. Posso ajustar parâmetros e executá-lo no ComfyUI.",
    userInitial: "U",
    assistantInitial: "Q",
    thinking: "Pensando",
    placeholder: "ex.: defina steps como 25 e execute o workflow...",
    addImage: "Adicionar imagem",
    output: "Saída",
    thinkingStatus: "Qwen está pensando…",
    errorPrefix: "Erro: {0}",

    modeWorkflows: "Workflows",
    modeOutputs: "Saídas",
    expandToLibrary: "Expandir para Biblioteca",
    librarySearchPlaceholder: "Buscar prompts, metadados, parâmetros, workflows… (/)",
    libraryFavorites: "Favoritos",
    libraryAllMedia: "Todas as Mídias",
    libraryWorkflowsFilter: "Workflows",
    libraryUnlinkedOutputs: "Externos / Outros",
    librarySubfoldersFilter: "Pastas",
    libraryRootFolder: "Raiz",
    libraryDateFilter: "Período",
    libraryDateAll: "Tudo",
    libraryDateToday: "Hoje",
    libraryDate7d: "7d",
    libraryDate30d: "30d",
    librarySortNewest: "Mais recentes",
    librarySortOldest: "Mais antigos",
    librarySortLargest: "Maior tamanho",
    librarySortName: "Nome A–Z",
    librarySortFavorites: "Favoritos primeiro",
    libraryReindex: "Sincronizar pasta",
    libraryReindexing: "Sincronizando…",
    libraryReindexDone: "Sincronizado ({0} arquivos, +{1} novos)",
    libraryClearFilters: "Limpar filtros",
    libraryNoResults: "Nenhuma saída corresponde à busca ou aos filtros atuais.",
    libraryStorageUsage: "{0} arquivos · {1}",
    librarySelectHint: "Selecione uma imagem, vídeo ou áudio para inspecionar seu prompt e metadados de geração.",
    libraryInspectorToggle: "Alternar inspetor",
    libraryFavoriteAdd: "Adicionar aos favoritos (F)",
    libraryFavoriteRemove: "Remover dos favoritos (F)",
    libraryBatchFavorite: "Favoritar",
    libraryBatchUnfavorite: "Desfavoritar",
    libraryDeleteFavoritesConfirm: "Atenção: {0} item(ns) selecionado(s) está(ão) marcado(s) como Favoritos. Excluir permanentemente?",
    libraryOpenFullscreen: "Abrir em tela cheia",

    libraryCollections: "Coleções",
    libraryNewCollection: "Nova coleção",
    libraryCollectionNamePlaceholder: "Nome da coleção…",
    libraryRenameCollection: "Renomear coleção",
    libraryDeleteCollectionConfirm: "Excluir a coleção '{0}'? Os arquivos de mídia no disco não serão excluídos.",
    libraryNoCollections: "Nenhuma coleção ainda",
    libraryAddToCollection: "Adicionar à coleção",
    libraryRemoveFromCollection: "Remover da coleção",
    libraryTags: "Tags",
    libraryAddTag: "Adicionar tag",
    libraryAddTagPlaceholder: "+ Adicionar tag…",
    libraryBatchAddTag: "Tag",
    libraryNotes: "Notas",
    libraryNotesPlaceholder: "Adicionar notas pessoais (pesquisáveis)…",
    libraryNotesSaved: "Salvo",
    libraryLayoutGrid: "Grade uniforme",
    libraryLayoutMasonry: "Layout Masonry",
    libraryDensitySmall: "Compacto",
    libraryDensityMedium: "Médio",
    libraryDensityLarge: "Grande",
    libraryGroupByDate: "Agrupar por data",
    libraryHoverPreview: "Prévia de vídeo ao passar o mouse",
    libraryDateGroupToday: "Hoje",
    libraryDateGroupYesterday: "Ontem",
    libraryDateGroupThisWeek: "Esta semana",
    libraryDateGroupThisMonth: "Este mês",
    lightboxZoomIn: "Mais zoom (+)",
    lightboxZoomOut: "Menos zoom (-)",
    lightboxZoomReset: "Redefinir zoom (0)",
    lightboxPrevFrame: "Quadro anterior (,)",
    lightboxNextFrame: "Próximo quadro (.)",
    lightboxLoop: "Repetir (L)",
    lightboxSpeed: "Velocidade de reprodução",

    libraryBatchEdit: "Edição em lote",
    libraryBatchTitle: "Edição em lote ({0})",
    libraryBatchSummary: "{0} selecionados · {1} · {2} fav.",
    libraryBatchTagsApplyAll: "Aplicar a todos",
    libraryBatchTagsRemoveAll: "Remover de todos",
    libraryBatchNotesCount: "{0}/{1} já possuem notas",
    libraryBatchNotesAppend: "Anexar",
    libraryBatchNotesReplace: "Substituir",
    libraryBatchNotesClear: "Limpar notas",
    libraryBatchNotesClearConfirm: "Limpar notas pessoais de todos os {0} item(ns) selecionado(s)?",
    libraryBatchNotesReplaceWarn: "O modo Substituir sobrescreverá as notas existentes em {0} item(ns).",
    libraryBatchApplyNotes: "Aplicar notas",
    libraryBatchCreateAndAdd: "Nova coleção e adicionar…",
    libraryBatchApplied: "Aplicado",

    libraryDateCustom: "Personalizado",
    libraryDateFrom: "De",
    libraryDateTo: "Até",
    libraryTimelineCalendar: "Calendário",
    libraryTimelineAllDates: "Todas as datas",
    libraryTimelineNoDates: "Nenhum item com data",
    libraryTimelineFilterMonth: "Filtrar mês inteiro",
    libraryTimelineModeDay: "Dia",
    libraryTimelineModeRange: "Intervalo",
    libraryTimelineRangeHint: "Clique no dia inicial e depois no dia final",
    libraryTimelinePrevMonth: "Mês ativo anterior",
    libraryTimelineNextMonth: "Próximo mês ativo",
    libraryGroupIsolate: "Filtrar este período",
    libraryGroupSelect: "Selecionar grupo",
    libraryGroupDeselect: "Desmarcar grupo",
    librarySearchDateHint: "Suporta date:AAAA-MM, date:AAAA-MM-DD, after:, before:",

    libraryCompare: "Comparar (A/B)",
    compareTitle: "Comparar A / B",
    compareSideBySide: "Lado a lado",
    compareSplitSlider: "Cortina deslizante",
    compareSwap: "Inverter A ↔ B (S)",
    compareOnlyDiffs: "Mostrar apenas diferenças",
    compareMetadataDiff: "Diff de metadados e parâmetros",
    compareNoDiffs: "Nenhuma diferença de metadados encontrada entre A e B.",
    compareField: "Campo",
    comparePlaySync: "Reproduzir em sincronia (Espaço)",
    comparePauseSync: "Pausar (Espaço)",
    compareRestartSync: "Reiniciar ambos",
    compareFileSize: "Tamanho",
    compareCreated: "Criado em",
    compareWorkflow: "Workflow",
    compareElapsed: "Tempo de execução",
    compareCost: "Custo",
    comparePrompt: "Prompt",
    compareExpandedPrompt: "Prompt expandido",
    libraryShowInFolder: "Mostrar na pasta",
    libraryOpenOutputsFolder: "Abrir pasta de saídas",
    libraryRename: "Renomear arquivo",
    libraryRenamePlaceholder: "Novo nome do arquivo…",
    libraryRenameError: "Não foi possível renomear o arquivo.",
    libraryExport: "Exportar…",
    exportTitle: "Exportar mídias para pasta",
    exportScope: "Itens para exportar",
    exportScopeSelected: "Selecionados ({0})",
    exportScopeFavorites: "Todos os Favoritos ({0})",
    exportScopeCollection: "Coleção",
    exportDestLabel: "Pasta de destino",
    exportDestPlaceholder: "Escolha ou digite o caminho da pasta de destino…",
    exportBrowse: "Procurar…",
    exportIncludeMeta: "Copiar também arquivos .meta.json",
    exportConflictLabel: "Se o arquivo já existir",
    exportConflictSkip: "Pular existentes",
    exportConflictRename: "Renomear (_1, _2)",
    exportStart: "Exportar arquivos",
    exportRunning: "Exportando…",
    exportDone: "{0} arquivo(s) exportado(s) ({1}){2}.",
    exportOpenDest: "Abrir pasta",
    storageCleanupPreserveFavorites: "Preservar Favoritos ({0} itens · {1})",
    storageCleanupPreserveFavoritesHint: "Mantém os arquivos favoritados, suas tags/notas/coleções e o histórico de jobs vinculado, excluindo todo o restante.",
    storageCleanupFavoritesBadge: "{0} favorito(s) protegido(s) ({1})",
    storageCleanupPreservedDone: " {0} favorito(s) preservado(s).",
    libraryCleanupPreset: "Limpeza: não fav. +30d",
    libraryExcludeFavoritesChip: "Somente não favoritos",

    modeEditor: "Editor",
    modeStudio: "Studio",
    studioEditMeta: "Editar no Studio (.meta)",
    studioCloneToCustom: "Clonar para Custom",
    studioTabCustom: "Custom",
    studioTabClone: "Clonar RunPod",
    studioTabComfy: "Comfy.org",
    studioTabImport: "Importar JSON",
    studioSave: "Salvar",
    studioSaveAndRun: "Salvar e Abrir",
    studioSync: "Atualizar do Comfy.org",
    studioDelete: "Excluir",
    studioDeleteRemoteConfirm: "Excluir também o workflow remoto no Comfy.org",
    studioNodesTitle: "Nós do Grafo",
    studioParamsTitle: "Formulário e Parâmetros (.meta)",
    studioPreviewTitle: "Preview ao Vivo",
    studioJsonMode: "JSON",
    studioVisualMode: "Visual",
    studioNoSelection: "Selecione um workflow customizado, clone um oficial do RunPod, baixe do Comfy.org ou importe um JSON API.",
    studioDownloadAndEdit: "Baixar e Editar",
    studioImportedBadge: "Importado",
    studioDropJsonHint: "Arraste um arquivo JSON API do ComfyUI aqui ou clique para selecionar",
    studioWidgetLabel: "Controle Visual",
    studioRoleLabel: "Papel",
    studioRoleNone: "Nenhum (campo simples)",
    studioRolePrimaryPrompt: "Prompt principal",
    studioRolePromptModifier: "Modificador de prompt",
    studioRoleRandomSeed: "Seed aleatória (-1)",
    studioRoleEnhancerToggle: "Alternador do enhancer",
    studioRoleBypassToggle: "Alternador de bypass",
    studioRoleMediaImage: "Entrada de imagem",
    studioRoleMediaVideo: "Entrada de vídeo",
    studioRoleMediaAudio: "Entrada de áudio",
    studioRoleResolutionSplit: "Divisão de resolução",
    studioTargetReadonly: "Target (somente leitura)",
    studioChangeBinding: "Alterar vínculo…",
    studioKeyDuplicate: "Esta chave já é usada por outro campo.",
    studioKeyIdLabel: "Chave (ID único)",
    studioSectionLabel: "Seção",
    studioSetPrimaryPrompt: "Definir como Prompt principal",
    studioPrimaryPromptBadge: "Prompt Principal",
    studioSearchOptionsPlaceholder: "Buscar opções…",
    studioWildcardPrefix: "Prefixo de wildcard",
    studioMaxImages: "Máx. de imagens",
    studioParentToggle: "Toggle pai (opcional)",
    studioAdvancedParam: "Avançado (key / target / cast / splits)",
    studioPrependPrompt: "Inserir antes do prompt principal",
    studioCastType: "Converter valor",
    studioSplits: "Dividir WxH nos destinos (separados por vírgula)",
    studioAddParam: "+ Adicionar parâmetro",
    studioAddPromptModifier: "Modificador de Prompt (Estilo / Câmera)",
    studioAddResolutionSplit: "Seletor de Resolução (split WxH)",
    studioAddCustomParam: "Parâmetro Personalizado",
    studioBypassGroups: "Grupos de Bypass (toggles opcionais)",
    studioAddBypassGroup: "Adicionar grupo",
    studioCreateBypassToggle: "Criar toggle",
    studioMoreWorkflowMeta: "Mais configurações (tags, ordem, endpoint)",
    studioDragToReorder: "Arraste para reordenar",
    studioStandardKeys: "Chaves padrão",
    studioValidate: "Validar",
    studioValidationPassed: "Workflow válido — nenhum problema encontrado",
    studioValidationErrors: "erros",
    studioValidationWarnings: "avisos",
    studioValidationInfos: "sugestões",
    studioAutoFix: "Corrigir",
    studioAutoFixAll: "Corrigir tudo",
    studioJumpToCard: "Ir para card",
    studioSaveAnyway: "Salvar mesmo assim",
    studioReviewIssues: "Revisar e corrigir",
    studioSaveValidationTitle: "Problemas encontrados antes de salvar",
    studioSeedRandomHint: "Use -1 para gerar um seed aleatório a cada envio",
    editorTitle: "Editor de Vídeo",
    editorSources: "Vídeos Selecionados",
    editorAddFromOutputs: "Adicionar de Saídas",
    editorAddAllFull: "Adicionar todos à sequência",
    editorEmptyTitle: "Nenhum vídeo no editor ainda",
    editorEmptyHint: "Selecione um ou mais vídeos na aba Saídas (seleção múltipla ou inspetor) para cortar e juntar aqui.",
    editorGoToOutputs: "Ir para Saídas",
    editorTrimIn: "Início",
    editorTrimOut: "Fim",
    editorSetIn: "Marcar Início (I)",
    editorSetOut: "Marcar Fim (O)",
    editorResetTrim: "Limpar corte",
    editorPlaySelection: "Loop na seleção",
    editorStepBack: "Voltar 1 frame (←)",
    editorStepForward: "Avançar 1 frame (→)",
    editorSelectedDuration: "Duração do corte",
    editorAddCutToTimeline: "Adicionar corte à sequência",
    editorAddFullToTimeline: "Adicionar inteiro",
    editorUpdateSegment: "Atualizar trecho",
    editorCancelEditSegment: "Cancelar edição",
    editorMuteSegment: "Silenciar áudio",
    editorTimelineTitle: "Sequência para Junção",
    editorTimelineEmpty: "Faça o preview de um vídeo acima, defina Início / Fim (opcional) e adicione à sequência.",
    editorTimelineTotal: "{0} trecho(s) · Total {1}",
    editorClearTimeline: "Limpar sequência",
    editorExportTitle: "Exportar Vídeo",
    editorFilename: "Nome do arquivo",
    editorSaveToOutputs: "Salvar na biblioteca de Saídas",
    editorSubfolder: "Subpasta em Saídas",
    editorDownloadFile: "Baixar pelo app/navegador",
    editorDestinationRequired: "Ative 'Salvar em Saídas' ou 'Baixar' para exportar.",
    editorModeLabel: "Modo de processamento",
    editorModeReencode: "Normalizado (corte exato no frame)",
    editorModeCopy: "Cópia direta rápida (se compatível)",
    editorFormatLabel: "Formato",
    editorQualityLabel: "Qualidade",
    editorQualityHigh: "Alta",
    editorQualityBalanced: "Balanceada",
    editorQualityCompact: "Compacta",
    editorResolutionLabel: "Resolução",
    editorResolutionAuto: "Auto (máxima)",
    editorResolutionFirst: "Igual ao 1º vídeo",
    editorFitLabel: "Ajuste de proporção",
    editorFitContain: "Ajustar (barras pretas)",
    editorFitCover: "Preencher (corte central)",
    editorIncludeAudio: "Incluir trilhas de áudio",
    editorExportBtn: "Renderizar e Exportar",
    editorRendering: "Renderizando…",
    editorRenderDone: "Vídeo renderizado com sucesso!",
    editorRenderCancelled: "Renderização cancelada.",
    editorOpenInOutputs: "Ver em Saídas",
    editorExportToFolder: "Exportar para pasta…",
    editorRevealFile: "Mostrar na pasta",
    editorDuplicateSegment: "Duplicar trecho",
    editorMoveLeft: "Mover para esquerda",
    editorMoveRight: "Mover para direita",
    editorRemoveSource: "Remover da lista",
    editorNoAudioTrack: "Sem áudio",
    libraryEditVideos: "Cortar / Juntar ({0})",
    libraryEditVideo: "Cortar / Editar vídeo",
    libraryEditVideosTooltip: "Abrir vídeos selecionados no Editor de Vídeo",
    editorModeTrimClip: "Recortar Clipe",
    editorModeSequencePreview: "Preview Montado",
    editorPreviewSequenceBtn: "Preview Montado",
    editorSequenceSegmentCounter: "Trecho {0} / {1}",
    editorSequenceLoop: "Loop da sequência",
    editorSequenceRestart: "Reiniciar",
    editorSequencePrev: "Trecho anterior",
    editorSequenceNext: "Próximo trecho",
    editorDragToReorder: "Arraste para reordenar",
    editorEditSegmentCut: "Editar corte",
    editorSaveProject: "Salvar Projeto",
    editorSaveProjectTitle: "Salvar projeto do Editor de Vídeo",
    editorProjectNamePlaceholder: "Nome do projeto…",
    editorProjectSaved: "Projeto salvo",
    editorOpenProject: "Abrir Projeto",
    editorExportProjectFile: "Exportar .fhproj.json",
    editorImportProjectFile: "Importar .fhproj.json",
    editorAutosaveBanner: "Há uma sessão salva automaticamente ({0} trecho(s) · {1}).",
    editorAutosaveRestored: "Restaurar rascunho automático",
    editorAutosaveSavedAt: "Salvo auto",
    editorProjectsTabDrafts: "Rascunhos Salvos ({0})",
    editorProjectsTabOutputs: "Vídeos Exportados (.fhproj.json) ({0})",
    editorProjectsEmptyDrafts: "Nenhum rascunho de projeto salvo ainda.",
    editorProjectsEmptyOutputs: "Nenhum vídeo exportado com arquivo .fhproj.json encontrado.",
    editorProjectsAutosaveLabel: "Último Auto-save",
    editorProjectsMissingBadge: "{0} clipe(s) ausente(s)",
    editorProjectsMissingWarning: "Alguns clipes originais deste projeto não estão mais em Saídas e foram ignorados: {0}",
    editorRestoreFromMeta: "Restaurar Projeto no Editor",
    editorDownloadProjectFile: "Baixar .fhproj.json",
    editorProjectFileSavedHint: "Arquivo de projeto salvo: {0}",
    editorConfirmRestoreTitle: "Já existe um projeto aberto no Editor",
    editorConfirmRestoreBody: "Deseja carregar '{0}' ({1} trecho(s) · {2}) substituindo o projeto atual ou anexando à sequência?",
    editorConfirmReplace: "Substituir projeto atual",
    editorConfirmAppend: "Anexar à sequência",
    editorProjectDeleteConfirm: "Excluir o projeto salvo '{0}'?",
    editorImportInvalidFile: "Não foi possível importar o projeto: arquivo .fhproj.json inválido.",
    editorUndo: "Desfazer (Ctrl+Z)",
    editorRedo: "Refazer (Ctrl+Y)",
    editorSegmentEffectsTitle: "Efeitos do Trecho #{0}",
    editorEffectsBtn: "Velocidade, Direção e Áudio",
    editorResetEffects: "Resetar efeitos",
    editorSpeedLabel: "Velocidade",
    editorDirectionLabel: "Direção",
    editorDirNormal: "Normal",
    editorDirReverse: "Reverso",
    editorDirBoomerang: "Boomerang",
    editorReverseLimitHint: "Máx. {0}s para Reverso / Boomerang",
    editorVolumeLabel: "Volume",
    editorFadeInLabel: "Fade In",
    editorFadeOutLabel: "Fade Out",
    editorTransitionLabel: "Transição",
    editorTransNone: "Corte seco (Nenhuma)",
    editorTransFade: "Crossfade",
    editorTransFadeBlack: "Fade para Preto",
    editorTransWipeLeft: "Wipe Esquerda",
    editorTransWipeRight: "Wipe Direita",
    editorTransSlideLeft: "Deslizar Esquerda",
    editorTransDissolve: "Dissolver",
    editorTransitionDuration: "Duração",
    editorTransitionClamped: "Duração efetiva ajustada para {0}s",
    editorApplyTransitionAll: "Aplicar a todos os cortes",
    editorPreviewReverseNotice: "Reverso / Boomerang toca para frente no preview — aplicado no render",
    editorPreviewVolBoostNotice: "Ganho de volume >100% aplicado no render",
    editorBadgeFade: "Fade",
    editorJumpLastFrame: "Ir para último frame (End)",
    editorCaptureFrame: "Capturar Frame",
    editorCaptureSaveFrames: "Salvar PNG em Saídas (frames/)",
    editorCaptureUseWorkflow: "Usar como Input no Workflow",
    editorCaptureCopy: "Copiar Frame",
    editorCaptureDownload: "Baixar PNG",
    editorFrameSavedToast: "Frame salvo em Saídas: {0}",
    editorFrameCopiedToast: "Frame copiado para a área de transferência",
    editorFrameCopyFailed: "Não foi possível copiar o frame",
    editorSplitAtPlayhead: "Dividir",
    editorSplitHint: "Dividir trecho no ponto atual do playhead",
    editorSplitToast: "Dividido em {0}",
    editorUseVideoInWorkflow: "Usar no Workflow",
    editorNoWorkflowInputSlot: "O workflow ativo não possui campo de entrada compatível para esta mídia.",
    editorWorkflowNoImageSlot: "O workflow ativo não tem slot de imagem",
    editorAddImageBtn: "Adicionar Imagem",
    editorPickImageTitle: "Adicionar Card de Imagem de Saídas",
    editorNoImagesFound: "Nenhuma imagem encontrada em Saídas.",
    editorImageDurationLabel: "Duração (s)",
    editorAddImageToTimeline: "Adicionar Imagem à Sequência",
    editorKenBurnsLabel: "Movimento (Ken Burns)",
    editorKbNone: "Estática",
    editorKbZoomIn: "Zoom In",
    editorKbZoomOut: "Zoom Out",
    editorKbPanLeft: "Pan Esquerda",
    editorKbPanRight: "Pan Direita",
    editorTextOverlayLabel: "Texto / Legenda",
    editorTextPlaceholder: "Digite a legenda ou título…",
    editorTextTop: "Topo",
    editorTextCenter: "Centro",
    editorTextBottom: "Base",
    editorTextSize: "Tam.",
    editorTextBoxOpacity: "Fundo",
    editorTextClear: "Limpar texto",
    editorAudioTrackTitle: "Trilha de Áudio Externa",
    editorAudioPickOutputs: "Escolher de Saídas",
    editorAudioUpload: "Enviar Áudio",
    editorAudioNoFiles: "Nenhum arquivo de áudio encontrado em Saídas.",
    editorAudioDuckingLabel: "Áudio do Vídeo",
    editorAudioOffsetLabel: "Atraso (s)",
    editorAudioLoopLabel: "Loop de áudio",
    editorAudioDisabledGifHint: "Áudio externo desativado ao exportar GIF/WebP.",
    editorHwAccelLabel: "Encoder",
    editorHwAuto: "Auto (GPU se disponível)",
    editorHwCpu: "CPU (libx264)",
    editorAnimatedNoAudioHint: "GIF e WebP são imagens animadas sem trilha de áudio.",
    editorImageBadge: "IMG",
    ctxUseAudioInEditor: "Usar como Trilha de Áudio no Editor",
    editorAudioAddedToast: "Trilha de áudio definida no Editor: {0}",

    librarySortLongest: "Maior duração",
    librarySortShortest: "Menor duração",
    cardInEditor: "No Editor",
    cardAddToEditor: "Adicionar ao Editor de Vídeo",
    cardAlreadyInEditor: "Já está no Editor de Vídeo",
    cardEditableProject: "Projeto .fhproj.json editável",
    cardHasAudio: "Contém áudio",
    editorAddedToast: "{0} vídeo(s) adicionado(s) ao Editor de Vídeo",
    editorOpenNow: "Abrir Editor",
    ctxAddToEditor: "Adicionar ao Editor de Vídeo",
    ctxOpenInEditor: "Abrir no Editor de Vídeo",
    ctxCompareWithSelected: "Comparar A/B com selecionado",
    ctxCopyPrompt: "Copiar prompt",
    ctxCopyExpandedPrompt: "Copiar prompt expandido",
    ctxCopyParams: "Copiar parâmetros (JSON)",
    ctxCopyPath: "Copiar caminho do arquivo",
    ctxCopyImage: "Copiar imagem",
    ctxPathCopied: "Caminho do arquivo copiado",
    ctxImageCopied: "Imagem copiada para a área de transferência",
    ctxFilterWorkflow: "Filtrar por este workflow",
    ctxFilterDay: "Filtrar por este dia",
    ctxCollections: "Coleções",
    ctxLoadingMeta: "Carregando metadados…",
    ctxBatchHeader: "{0} itens selecionados",
    ctxBatchAddToEditor: "Adicionar {0} vídeo(s) ao Editor",
    ctxBatchOpenInEditor: "Abrir {0} vídeo(s) no Editor",
    wildcardsManager: "Gerenciador de Wildcards",
    wildcardsManageBtn: "Gerenciar",
    wildcardsSaveSelection: "Salvar como wildcard",
    wildcardsSearchPlaceholder: "Buscar chave…",
    wildcardsSearchContent: "Buscar nos itens",
    wildcardsFilterAll: "Todos",
    wildcardsFilterCustom: "Meus",
    wildcardsFilterOverrides: "Overrides",
    wildcardsFilterGarage: "Garage",
    wildcardsFilterWorkflow: "Workflow",
    wildcardsNew: "Novo",
    wildcardsImport: "Importar",
    wildcardsExport: "Exportar",
    wildcardsInsertPrompt: "Inserir no prompt",
    wildcardsCopyToken: "Copiar token",
    wildcardsTokenCopied: "Copiado",
    wildcardsCustomizeOverride: "Personalizar (Override)",
    wildcardsCloneCustom: "Clonar",
    wildcardsRestoreDefault: "Restaurar padrão",
    wildcardsRename: "Renomear",
    wildcardsDelete: "Excluir",
    wildcardsModeVisual: "Visual",
    wildcardsModeCode: "Código (YAML/TXT)",
    wildcardsGarageNotice: "Sincronizado do ComfyUI-Garage (somente leitura). Clique em Personalizar para criar um override seguro que sobrevive às atualizações.",
    wildcardsOverrideNotice: "Sobrescrevendo padrão do Garage ({0} itens). Restaurar remove seu override e volta ao padrão.",
    wildcardsAddItem: "Adicionar item",
    wildcardsPasteList: "Colar lista",
    wildcardsPastePlaceholder: "Cole um item por linha…",
    wildcardsPasteApply: "Adicionar linhas",
    wildcardsDeduplicate: "Deduplicar",
    wildcardsSortAZ: "Ordenar A–Z",
    wildcardsAiGenerate: "Gerar com IA",
    wildcardsFilterItems: "Filtrar itens…",
    wildcardsUnsaved: "Alterações não salvas",
    wildcardsDiscard: "Descartar",
    wildcardsSave: "Salvar",
    wildcardsSaved: "Salvo",
    wildcardsPlaygroundTitle: "Live Playground",
    wildcardsPlaygroundTemplate: "Template de teste",
    wildcardsPlaygroundCount: "Amostras",
    wildcardsPlaygroundSeed: "Seed (auto)",
    wildcardsPlaygroundReroll: "Sortear",
    wildcardsPlaygroundUnresolved: "Não resolvidos:",
    wildcardsPlaygroundDirtyHint: "Testando versão salva — salve para pré-visualizar edições",
    wildcardsUsedBy: "Usado em",
    wildcardsUsedByNone: "Nenhuma referência encontrada",
    wildcardsNoSelection: "Selecione um wildcard na árvore ou crie um novo.",
    wildcardsCreateTitle: "Criar novo wildcard",
    wildcardsKeyLabel: "Chave do wildcard (ex.: custom/lighting/neon)",
    wildcardsCreateBtn: "Criar",
    wildcardsConfirmDiscard: "Descartar alterações não salvas?",
    wildcardsConfirmDelete: "Excluir wildcard personalizado __{0}__?",
    wildcardsConfirmRestore: "Remover seu override de __{0}__ e restaurar padrão do Garage?",
    wildcardsAiTitle: "Gerador de Wildcards com IA",
    wildcardsAiPromptPlaceholder: "Descreva os itens a gerar (ex.: becos neon noturnos)…",
    wildcardsAiCount: "Quantidade",
    wildcardsAiUseSyntax: "Usar sintaxe {a|b}",
    wildcardsAiRun: "Gerar",
    wildcardsAiAddSelected: "Adicionar {0} selecionados",
    wildcardsAiNeedLlm: "Configure um LLM em Configurações → Prompt Assist para usar geração com IA.",
    wildcardsAiOpenSettings: "Abrir Config. LLM",
    wildcardsImportTitle: "Importar / Exportar Wildcards",
    wildcardsImportChooseFile: "Escolher arquivo .yaml / .txt",
    wildcardsImportNamespace: "Namespace de destino",
    wildcardsImportConflict: "Em caso de conflito",
    wildcardsConflictRename: "Renomear (manter ambos)",
    wildcardsConflictSkip: "Ignorar existentes",
    wildcardsConflictOverwrite: "Sobrescrever",
    wildcardsImportPrefixYaml: "Prefixar chaves YAML com o namespace",
    wildcardsImportRun: "Importar",
    wildcardsExportScope: "Escopo",
    wildcardsExportAllUser: "Todos os meus wildcards",
    wildcardsExportSelectedKey: "Chave selecionada",
    wildcardsExportFormat: "Formato",
    wildcardsExportDownload: "Baixar arquivo",
    wildcardsExpandAll: "Expandir todos",
    wildcardsCollapseAll: "Recolher todos",
    wildcardsFolderToggleHint: "Clique ou clique duplo para expandir/recolher",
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
