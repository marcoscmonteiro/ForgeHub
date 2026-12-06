import { AlertTriangle, Cpu, RefreshCw, Server } from "lucide-react";
import { format, useT } from "../../i18n";
import { Badge, Button, TextInput } from "../ui";

interface Props {
  endpointId: string;
  endpointKind: "serverless" | "pod" | "";
  hasApiKey: boolean;
  remoteWorkersMax: number | null;
  remoteWorkersMin: number | null;
  refreshingEndpoint: boolean;
  onRefreshEndpoint: () => void;
  batchConcurrency: number;
  batchConcurrencyInput: string;
  onBatchConcurrencyInputChange: (val: string) => void;
  onBatchConcurrencyBlur: () => void;
  onQuickSetBatchConcurrency: (val: number) => void;
  remoteWorkersInput: string;
  onRemoteWorkersInputChange: (val: string) => void;
  onRemoteWorkersBlur: () => void;
  syncLocalOnRemoteApply: boolean;
  onSyncLocalOnRemoteApplyChange: (checked: boolean) => void;
  updatingRemoteWorkers: boolean;
  onApplyRemoteWorkers: () => void;
  workersMsg: string;
  workersErr: string;
}

export default function RunpodConcurrencyCard({
  endpointId,
  endpointKind,
  hasApiKey,
  remoteWorkersMax,
  remoteWorkersMin,
  refreshingEndpoint,
  onRefreshEndpoint,
  batchConcurrency,
  batchConcurrencyInput,
  onBatchConcurrencyInputChange,
  onBatchConcurrencyBlur,
  onQuickSetBatchConcurrency,
  remoteWorkersInput,
  onRemoteWorkersInputChange,
  onRemoteWorkersBlur,
  syncLocalOnRemoteApply,
  onSyncLocalOnRemoteApplyChange,
  updatingRemoteWorkers,
  onApplyRemoteWorkers,
  workersMsg,
  workersErr,
}: Props) {
  const t = useT();
  const trimmedEndpoint = endpointId.trim();
  const isPod = endpointKind === "pod" || /^https?:\/\//i.test(trimmedEndpoint);
  const isServerless = !!trimmedEndpoint && !isPod;
  const parsedRemote = parseInt(remoteWorkersInput, 10);
  const remoteInputValid = !Number.isNaN(parsedRemote) && parsedRemote >= 1 && parsedRemote <= 50;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-bg-elev/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
          <span className="flex h-5 w-5 items-center justify-center rounded-md border border-accent/40 bg-accent/15 text-accent">
            {isPod ? <Server size={11} /> : <Cpu size={11} />}
          </span>
          {t.runpodConcurrencySection}
        </div>
        <div className="flex items-center gap-2">
          {isPod && (
            <Badge tone="muted">{t.runpodModePod}</Badge>
          )}
          {isServerless && (
            <Badge tone="accent">
              {t.runpodModeServerless}
              {remoteWorkersMax != null ? ` · ${format(t.runpodRemoteWorkersBadge, remoteWorkersMax)}` : ""}
            </Badge>
          )}
          {isServerless && hasApiKey && (
            <button
              type="button"
              onClick={onRefreshEndpoint}
              disabled={refreshingEndpoint}
              className="flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline disabled:opacity-50"
            >
              <RefreshCw size={10} className={refreshingEndpoint ? "animate-spin" : ""} />
              {t.runpodCheckEndpoint}
            </button>
          )}
        </div>
      </div>

      {/* Local ForgeHub batch concurrency */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-panel px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-medium text-text">{t.batchConcurrencyLabel}</div>
          {isServerless && remoteWorkersMax != null && (
            <div className="mt-0.5 text-[10px] text-muted">
              {t.runpodRemoteWorkersLabel}: <strong className="font-mono text-text">{remoteWorkersMax}</strong>
              {remoteWorkersMin != null && ` (min ${remoteWorkersMin})`}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isServerless && remoteWorkersMax != null && remoteWorkersMax >= 1 && batchConcurrency !== remoteWorkersMax && (
            <button
              type="button"
              onClick={() => onQuickSetBatchConcurrency(Math.min(50, remoteWorkersMax))}
              className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent-hover transition-colors hover:bg-accent/20"
            >
              {format(t.runpodMatchRemote, Math.min(50, remoteWorkersMax))}
            </button>
          )}
          {isPod && batchConcurrency > 1 && (
            <button
              type="button"
              onClick={() => onQuickSetBatchConcurrency(1)}
              className="rounded-md border border-warning/40 bg-warning/10 px-2 py-1 text-[10px] font-semibold text-warning transition-colors hover:bg-warning/20"
            >
              {t.runpodSetToOne}
            </button>
          )}
          <TextInput
            type="number"
            min={1}
            max={50}
            value={batchConcurrencyInput}
            onChange={(e) => onBatchConcurrencyInputChange(e.target.value)}
            onBlur={onBatchConcurrencyBlur}
            className="w-20 py-1 text-right font-mono text-[12px]"
          />
        </div>
      </div>

      {/* Contextual warnings */}
      {isPod && batchConcurrency > 1 && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>{t.runpodPodConcurrencyHint}</span>
        </div>
      )}

      {isServerless && remoteWorkersMax != null && batchConcurrency > remoteWorkersMax && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>{format(t.runpodAboveRemoteHint, batchConcurrency, remoteWorkersMax)}</span>
        </div>
      )}

      {isServerless && batchConcurrency >= 8 && (
        <div className="text-[10px] text-muted">
          {t.runpodHighConcurrencyHint}
        </div>
      )}

      {/* Level 2: Explicit remote Serverless workers.max update */}
      {isServerless && (
        <div className="space-y-2.5 rounded-lg border border-border bg-panel/80 p-3">
          <div>
            <div className="text-[11px] font-semibold text-text">{t.runpodRemoteScaleTitle}</div>
            <div className="mt-0.5 text-[10px] leading-relaxed text-muted">{t.runpodRemoteScaleHint}</div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TextInput
              type="number"
              min={1}
              max={50}
              value={remoteWorkersInput}
              onChange={(e) => onRemoteWorkersInputChange(e.target.value)}
              onBlur={onRemoteWorkersBlur}
              disabled={updatingRemoteWorkers || !hasApiKey}
              placeholder="1–50"
              className="w-24 py-1 text-right font-mono text-[12px]"
            />
            <Button
              type="button"
              variant="ghost"
              disabled={updatingRemoteWorkers || !hasApiKey || !remoteInputValid}
              onClick={onApplyRemoteWorkers}
              className="border-accent/50 bg-accent/10 px-3 py-1.5 text-[11px] text-accent-hover hover:bg-accent/20"
            >
              {updatingRemoteWorkers ? t.runpodApplyingRemoteWorkers : t.runpodApplyRemoteWorkers}
            </Button>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted">
            <input
              type="checkbox"
              checked={syncLocalOnRemoteApply}
              onChange={(e) => onSyncLocalOnRemoteApplyChange(e.target.checked)}
              disabled={updatingRemoteWorkers}
              className="accent-[var(--color-accent)]"
            />
            <span>{t.runpodSyncLocalCheckbox}</span>
          </label>

          {workersMsg && (
            <div className="rounded-md bg-success/10 px-2.5 py-1.5 text-[11px] text-success">
              {workersMsg}
            </div>
          )}
          {workersErr && (
            <div className="rounded-md bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">
              {workersErr}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
