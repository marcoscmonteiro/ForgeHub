import clsx from "clsx";
import {
  Calendar,
  Check,
  ChevronRight,
  ClipboardCopy,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FolderHeart,
  FolderOpen,
  FolderUp,
  History,
  ImageDown,
  Layers,
  Loader2,
  Maximize2,
  Music,
  Pencil,
  RotateCcw,
  Scissors,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  ForgeHubClient,
  JobRecord,
  LibraryCollectionFacet,
  OutputFile,
  OutputJobLookup,
} from "../api";
import { format, useT } from "../i18n";
import { copyImageToClipboard } from "../utils/mediaFormat";
import { isAudioFile, isVideoFile } from "./OutputThumb";

interface Props {
  x: number;
  y: number;
  onClose: () => void;
  client: ForgeHubClient;
  target: OutputFile;
  batchItems?: OutputFile[];
  lookup?: OutputJobLookup | null;
  loadingLookup?: boolean;
  isInEditor?: boolean;
  collections?: LibraryCollectionFacet[];
  targetCollectionIds?: string[];
  compareTarget?: OutputFile | null;
  canReference?: boolean;
  canUsePrompt?: boolean;
  mediaHidden?: boolean;
  onPreview?: (o: OutputFile, lookupJob?: JobRecord | null) => void;
  onAddToEditor?: (videos: OutputFile[]) => void;
  onOpenInEditor?: (videos: OutputFile[]) => void;
  onUseAudioInEditor?: (audio: OutputFile) => void;
  onRestoreEditorProject?: (o: OutputFile) => void | Promise<void>;
  onImportJob?: (job: JobRecord) => void | Promise<void>;
  onUsePromptOnly?: (prompt: string) => void;
  onOpenInHistory?: (jobId?: string) => void;
  onDeleteJob?: (jobId: string) => Promise<void>;
  onUseAsInput?: (o: OutputFile) => Promise<void>;
  onCompareWithSelected?: (other: OutputFile, target: OutputFile) => void;
  onToggleFavorite?: (o: OutputFile) => Promise<void>;
  onToggleCollection?: (o: OutputFile, collectionId: string, add: boolean) => Promise<void>;
  onFilterWorkflow?: (workflowId: string) => void;
  onFilterDate?: (mtime: number) => void;
  onStartRename?: (o: OutputFile) => void;
  onExport?: (items: OutputFile[]) => void;
  onRevealInFolder?: (o: OutputFile) => void;
  onDelete?: (o: OutputFile) => Promise<void>;
  onBatchCompare?: (pair: [OutputFile, OutputFile]) => void;
  onBatchEdit?: () => void;
  onBatchFavorite?: (items: OutputFile[], favorite: boolean) => Promise<void>;
  onBatchDownload?: (items: OutputFile[]) => Promise<void>;
  onBatchDelete?: (items: OutputFile[]) => Promise<void>;
  onNotify?: (msg: string) => void;
}

export default function MediaContextMenu({
  x,
  y,
  onClose,
  client,
  target,
  batchItems,
  lookup = null,
  loadingLookup = false,
  isInEditor = false,
  collections,
  targetCollectionIds = [],
  compareTarget = null,
  canReference = false,
  canUsePrompt = false,
  mediaHidden = false,
  onPreview,
  onAddToEditor,
  onOpenInEditor,
  onUseAudioInEditor,
  onRestoreEditorProject,
  onImportJob,
  onUsePromptOnly,
  onOpenInHistory,
  onDeleteJob,
  onUseAsInput,
  onCompareWithSelected,
  onToggleFavorite,
  onToggleCollection,
  onFilterWorkflow,
  onFilterDate,
  onStartRename,
  onExport,
  onRevealInFolder,
  onDelete,
  onBatchCompare,
  onBatchEdit,
  onBatchFavorite,
  onBatchDownload,
  onBatchDelete,
  onNotify,
}: Props) {
  const t = useT();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });
  const [collectionsOpen, setCollectionsOpen] = useState(false);

  const isBatch = Array.isArray(batchItems) && batchItems.length > 1;
  const isVid = isVideoFile(target.filename);
  const isAud = isAudioFile(target.filename);
  const isImg = !isVid && !isAud;

  const job = lookup?.job ?? null;
  const isVideoEditorJob = job?.workflow_id === "video-editor";
  const hasEditorProject = Boolean(target.has_editor_project || lookup?.has_editor_project);
  const isJobStore = lookup?.source === "job_store" && job !== null;
  const rawPrompt = job ? String((job.parameters?.prompt as string) || "").trim() : "";
  const expandedPrompt = job ? String((job.parameters_expanded?.prompt as string) || "").trim() : "";
  const promptToUse = rawPrompt || expandedPrompt;
  const hasParams = Boolean(job && job.parameters && Object.keys(job.parameters).length > 0);
  const effectiveWorkflowId = target.workflow_id || job?.workflow_id || "";

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = x;
    let top = y;
    if (left + rect.width > vw - pad) {
      left = Math.max(pad, vw - rect.width - pad);
    }
    if (top + rect.height > vh - pad) {
      top = Math.max(pad, vh - rect.height - pad);
    }
    setPos({ left, top });
  }, [x, y, collectionsOpen, loadingLookup, lookup, isBatch]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const el = menuRef.current;
        if (!el) return;
        const buttons = Array.from(
          el.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")
        );
        if (buttons.length === 0) return;
        e.preventDefault();
        const curIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const nextIdx =
          curIdx === -1
            ? delta > 0
              ? 0
              : buttons.length - 1
            : (curIdx + delta + buttons.length) % buttons.length;
        buttons[nextIdx]?.focus();
      }
    };
    const onScrollOrResize = () => onClose();

    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [onClose]);

  const itemCls =
    "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] text-text transition-colors hover:bg-panel-hover focus:bg-panel-hover focus:outline-none disabled:opacity-40";
  const dangerCls =
    "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] text-danger transition-colors hover:bg-danger/15 focus:bg-danger/15 focus:outline-none disabled:opacity-40";
  const sep = <div className="my-1 border-t border-border/70" />;

  async function copyToClipboard(text: string, label: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.(label);
    } catch {
      /* ignore clipboard error */
    }
    onClose();
  }

  async function handleCopyPath() {
    try {
      const res = await client.revealOutput(target, false);
      if (res.path) {
        await navigator.clipboard.writeText(res.path);
        onNotify?.(t.ctxPathCopied);
      }
    } catch {
      /* ignore */
    }
    onClose();
  }

  async function handleCopyImage() {
    const ok = await copyImageToClipboard(target.url);
    if (ok) onNotify?.(t.ctxImageCopied);
    onClose();
  }

  const batchMedia = isBatch ? batchItems.filter((it) => !isAudioFile(it.filename)) : [];

  return createPortal(
    <div
      ref={menuRef}
      data-no-marquee="true"
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.left, top: pos.top, animation: "fh-fade-up .1s ease-out" }}
      className="fixed z-[70] min-w-[235px] max-w-[290px] rounded-xl border border-border-strong bg-panel/95 p-1.5 text-[12px] shadow-[var(--shadow-pop)] backdrop-blur-md"
    >
      {isBatch && batchItems ? (
        <>
          <div className="mb-1 flex items-center justify-between border-b border-border/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-faint">
            <span>{format(t.ctxBatchHeader, batchItems.length)}</span>
          </div>

          {batchItems.length === 2 && onBatchCompare && (
            <button
              type="button"
              onClick={() => {
                onBatchCompare([batchItems[0], batchItems[1]]);
                onClose();
              }}
              className={itemCls}
            >
              <Columns2 size={13} className="text-emerald-300" />
              <span>{t.libraryCompare}</span>
            </button>
          )}

          {batchMedia.length > 0 && onAddToEditor && (
            <button
              type="button"
              onClick={() => {
                onAddToEditor(batchMedia);
                onClose();
              }}
              className={itemCls}
            >
              <Scissors size={13} className="text-accent-hover" />
              <span>{format(t.ctxBatchAddToEditor, batchMedia.length)}</span>
            </button>
          )}

          {batchMedia.length > 0 && onOpenInEditor && (
            <button
              type="button"
              onClick={() => {
                onOpenInEditor(batchMedia);
                onClose();
              }}
              className={itemCls}
            >
              <ExternalLink size={13} className="text-accent-hover" />
              <span>{format(t.ctxBatchOpenInEditor, batchMedia.length)}</span>
            </button>
          )}

          {onBatchEdit && (
            <button
              type="button"
              onClick={() => {
                onBatchEdit();
                onClose();
              }}
              className={itemCls}
            >
              <Layers size={13} className="text-accent" />
              <span>{t.libraryBatchEdit} ({batchItems.length})</span>
            </button>
          )}

          {sep}

          {onBatchFavorite && (
            <>
              <button
                type="button"
                onClick={() => {
                  void onBatchFavorite(batchItems, true);
                  onClose();
                }}
                className={itemCls}
              >
                <Star size={13} className="fill-amber-400 text-amber-400" />
                <span>{t.libraryBatchFavorite}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void onBatchFavorite(batchItems, false);
                  onClose();
                }}
                className={itemCls}
              >
                <Star size={13} className="text-muted" />
                <span>{t.libraryBatchUnfavorite}</span>
              </button>
            </>
          )}

          {onExport && (
            <button
              type="button"
              onClick={() => {
                onExport(batchItems);
                onClose();
              }}
              className={itemCls}
            >
              <FolderUp size={13} className="text-muted" />
              <span>{t.libraryExport}</span>
            </button>
          )}

          {onBatchDownload && (
            <button
              type="button"
              onClick={() => {
                void onBatchDownload(batchItems);
                onClose();
              }}
              className={itemCls}
            >
              <Download size={13} className="text-muted" />
              <span>{t.download}</span>
            </button>
          )}

          {onBatchDelete && (
            <>
              {sep}
              <button
                type="button"
                onClick={() => {
                  void onBatchDelete(batchItems);
                  onClose();
                }}
                className={dangerCls}
              >
                <Trash2 size={13} />
                <span>{t.delete} ({batchItems.length})</span>
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <div className="mb-1 flex items-center justify-between gap-2 border-b border-border/60 px-2.5 py-1">
            <span className="truncate font-mono text-[10px] text-faint" title={target.filename}>
              {target.filename}
            </span>
            {loadingLookup && <Loader2 size={11} className="shrink-0 animate-spin text-accent" />}
          </div>

          {!mediaHidden && onPreview && (
            <button
              type="button"
              onClick={() => {
                onPreview(target, job);
                onClose();
              }}
              className={itemCls}
            >
              <Maximize2 size={13} className="text-muted" />
              <span>{t.libraryOpenFullscreen}</span>
            </button>
          )}

          {(isVid || isImg) && onAddToEditor && (
            <button
              type="button"
              onClick={() => {
                onAddToEditor([target]);
                onClose();
              }}
              className={itemCls}
            >
              {isInEditor ? (
                <Check size={13} className="text-emerald-400" />
              ) : (
                <Scissors size={13} className="text-accent-hover" />
              )}
              <span>{isInEditor ? t.cardAlreadyInEditor : t.ctxAddToEditor}</span>
            </button>
          )}

          {(isVid || isImg) && onOpenInEditor && (
            <button
              type="button"
              onClick={() => {
                onOpenInEditor([target]);
                onClose();
              }}
              className={itemCls}
            >
              <ExternalLink size={13} className="text-accent-hover" />
              <span>{t.ctxOpenInEditor}</span>
            </button>
          )}

          {isAud && onUseAudioInEditor && (
            <button
              type="button"
              onClick={() => {
                onUseAudioInEditor(target);
                onClose();
              }}
              className={itemCls}
            >
              <Music size={13} className="text-accent-hover" />
              <span>{t.ctxUseAudioInEditor}</span>
            </button>
          )}

          {hasEditorProject && onRestoreEditorProject && (
            <button
              type="button"
              onClick={() => {
                void onRestoreEditorProject(target);
                onClose();
              }}
              className={itemCls}
            >
              <Scissors size={13} className="text-accent" />
              <span>{t.editorRestoreFromMeta}</span>
            </button>
          )}

          {hasEditorProject && (
            <a
              href={client.outputProjectDownloadUrl(target)}
              download={lookup?.project_filename || undefined}
              onClick={onClose}
              className={itemCls}
            >
              <Download size={13} className="text-muted" />
              <span>{t.editorDownloadProjectFile}</span>
            </a>
          )}

          {/* Metadata actions */}
          {(loadingLookup || job) && sep}

          {loadingLookup && !job && (
            <div className="flex items-center gap-2 px-2.5 py-1.5 text-[11px] italic text-faint">
              <Loader2 size={12} className="animate-spin text-accent" />
              <span>{t.ctxLoadingMeta}</span>
            </div>
          )}

          {job && onImportJob && !isVideoEditorJob && (
            <button
              type="button"
              onClick={() => {
                void onImportJob(job);
                onClose();
              }}
              className={itemCls}
            >
              <RotateCcw size={13} className="text-accent-hover" />
              <span>{t.importToForm}</span>
            </button>
          )}

          {job && canUsePrompt && promptToUse && onUsePromptOnly && (
            <button
              type="button"
              onClick={() => {
                onUsePromptOnly(promptToUse);
                onClose();
              }}
              className={itemCls}
            >
              <Sparkles size={13} className="text-accent" />
              <span>{t.usePromptOnly}</span>
            </button>
          )}

          {job && promptToUse && (
            <button
              type="button"
              onClick={() => void copyToClipboard(promptToUse, t.copied)}
              className={itemCls}
            >
              <Copy size={13} className="text-muted" />
              <span>{t.ctxCopyPrompt}</span>
            </button>
          )}

          {job && expandedPrompt && expandedPrompt !== rawPrompt && (
            <button
              type="button"
              onClick={() => void copyToClipboard(expandedPrompt, t.copied)}
              className={itemCls}
            >
              <Copy size={13} className="text-muted" />
              <span>{t.ctxCopyExpandedPrompt}</span>
            </button>
          )}

          {hasParams && job && (
            <button
              type="button"
              onClick={() =>
                void copyToClipboard(JSON.stringify(job.parameters, null, 2), t.copied)
              }
              className={itemCls}
            >
              <Copy size={13} className="text-muted" />
              <span>{t.ctxCopyParams}</span>
            </button>
          )}

          {onOpenInHistory && (isJobStore || job) && (
            <button
              type="button"
              onClick={() => {
                onOpenInHistory(isJobStore && job ? job.job_id : undefined);
                onClose();
              }}
              className={itemCls}
            >
              <History size={13} className="text-muted" />
              <span>{t.openInHistory}</span>
            </button>
          )}

          {isJobStore && job && onDeleteJob && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(t.removeFromHistoryConfirm)) {
                  void onDeleteJob(job.job_id);
                }
                onClose();
              }}
              className={itemCls}
            >
              <Trash2 size={13} className="text-muted" />
              <span>{t.removeFromHistory}</span>
            </button>
          )}

          {sep}

          {/* Reference, Compare, Favorite, Collections & Quick Filters */}
          {canReference && onUseAsInput && (
            <button
              type="button"
              onClick={() => {
                void onUseAsInput(target);
                onClose();
              }}
              className={itemCls}
            >
              <ImageDown size={13} className="text-accent" />
              <span>{t.useAsInput}</span>
            </button>
          )}

          {compareTarget &&
            onCompareWithSelected &&
            `${compareTarget.subfolder}/${compareTarget.filename}` !==
              `${target.subfolder}/${target.filename}` && (
              <button
                type="button"
                onClick={() => {
                  onCompareWithSelected(compareTarget, target);
                  onClose();
                }}
                className={itemCls}
              >
                <Columns2 size={13} className="text-emerald-300" />
                <span>{t.ctxCompareWithSelected}</span>
              </button>
            )}

          {onToggleFavorite && (
            <button
              type="button"
              onClick={() => {
                void onToggleFavorite(target);
                onClose();
              }}
              className={itemCls}
            >
              <Star
                size={13}
                className={
                  target.is_favorite ? "fill-amber-400 text-amber-400" : "text-muted"
                }
              />
              <span>
                {target.is_favorite ? t.libraryFavoriteRemove : t.libraryFavoriteAdd}
              </span>
            </button>
          )}

          {onToggleCollection && collections && collections.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setCollectionsOpen((v) => !v)}
                className={itemCls}
              >
                <FolderHeart size={13} className="text-muted" />
                <span className="flex-1">{t.ctxCollections}</span>
                <ChevronRight
                  size={12}
                  className={clsx(
                    "text-faint transition-transform",
                    collectionsOpen && "rotate-90"
                  )}
                />
              </button>
              {collectionsOpen && (
                <div className="my-1 ml-3 max-h-36 space-y-0.5 overflow-y-auto border-l border-border/70 pl-2">
                  {collections.map((col) => {
                    const member = targetCollectionIds.includes(col.collection_id);
                    return (
                      <button
                        key={col.collection_id}
                        type="button"
                        onClick={() =>
                          void onToggleCollection(target, col.collection_id, !member)
                        }
                        className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[11px] text-muted transition-colors hover:bg-panel-hover hover:text-text"
                      >
                        <span
                          className={clsx(
                            "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border",
                            member
                              ? "border-accent bg-accent text-white"
                              : "border-border-strong bg-bg-elev"
                          )}
                        >
                          {member && <Check size={9} />}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{col.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {onFilterWorkflow && effectiveWorkflowId && (
            <button
              type="button"
              onClick={() => {
                onFilterWorkflow(effectiveWorkflowId);
                onClose();
              }}
              className={itemCls}
            >
              <Layers size={13} className="text-muted" />
              <span>{t.ctxFilterWorkflow}</span>
            </button>
          )}

          {onFilterDate && target.mtime && target.mtime > 0 && (
            <button
              type="button"
              onClick={() => {
                onFilterDate(target.mtime!);
                onClose();
              }}
              className={itemCls}
            >
              <Calendar size={13} className="text-muted" />
              <span>{t.ctxFilterDay}</span>
            </button>
          )}

          {onStartRename && (
            <button
              type="button"
              onClick={() => {
                onStartRename(target);
                onClose();
              }}
              className={itemCls}
            >
              <Pencil size={13} className="text-muted" />
              <span>{t.libraryRename}</span>
            </button>
          )}

          {sep}

          {/* Disk, Clipboard & Delete */}
          {onExport && (
            <button
              type="button"
              onClick={() => {
                onExport([target]);
                onClose();
              }}
              className={itemCls}
            >
              <FolderUp size={13} className="text-muted" />
              <span>{t.libraryExport}</span>
            </button>
          )}

          {onRevealInFolder && (
            <button
              type="button"
              onClick={() => {
                onRevealInFolder(target);
                onClose();
              }}
              className={itemCls}
            >
              <FolderOpen size={13} className="text-muted" />
              <span>{t.libraryShowInFolder}</span>
            </button>
          )}

          <button type="button" onClick={() => void handleCopyPath()} className={itemCls}>
            <ClipboardCopy size={13} className="text-muted" />
            <span>{t.ctxCopyPath}</span>
          </button>

          {isImg && (
            <button type="button" onClick={() => void handleCopyImage()} className={itemCls}>
              <ClipboardCopy size={13} className="text-muted" />
              <span>{t.ctxCopyImage}</span>
            </button>
          )}

          <a
            href={target.url}
            download={target.filename}
            onClick={onClose}
            className={itemCls}
          >
            <Download size={13} className="text-muted" />
            <span>{t.download}</span>
          </a>

          {onDelete && (
            <>
              {sep}
              <button
                type="button"
                onClick={() => {
                  void onDelete(target);
                  onClose();
                }}
                className={dangerCls}
              >
                <Trash2 size={13} />
                <span>{t.delete}</span>
              </button>
            </>
          )}
        </>
      )}
    </div>,
    document.body
  );
}
