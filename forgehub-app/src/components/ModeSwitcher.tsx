import clsx from "clsx";
import { Images, Layers } from "lucide-react";
import { useT } from "../i18n";

export type AppMode = "workflows" | "outputs";

interface Props {
  mode: AppMode;
  onChange: (mode: AppMode) => void;
  favoritesCount?: number;
}

export default function ModeSwitcher({ mode, onChange, favoritesCount }: Props) {
  const t = useT();

  return (
    <div>
      <div className="flex items-center gap-2.5">
        <img
          src="./logo.png"
          alt="ForgeHub"
          className="h-9 w-9 rounded-xl object-cover ring-1 ring-border-strong shadow-[0_0_16px_rgb(124_92_255/0.15)]"
        />
        <div>
          <div className="bg-gradient-to-r from-text to-accent-hover bg-clip-text text-[15px] font-bold tracking-tight text-transparent">
            ForgeHub
          </div>
          <div className="text-[11px] tracking-wide text-faint">{t.tagline}</div>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Workspace mode"
        className="mt-3.5 grid grid-cols-2 gap-1 rounded-xl border border-border bg-panel/80 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "workflows"}
          onClick={() => onChange("workflows")}
          title={`${t.modeWorkflows} (Ctrl+1)`}
          className={clsx(
            "flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-all duration-150",
            mode === "workflows"
              ? "bg-accent/18 text-text ring-1 ring-accent/50 shadow-[0_0_12px_rgb(124_92_255/0.18)]"
              : "text-muted hover:bg-panel-hover hover:text-text",
          )}
        >
          <Layers size={13} className={mode === "workflows" ? "text-accent-hover" : ""} />
          <span className="truncate">{t.modeWorkflows}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === "outputs"}
          onClick={() => onChange("outputs")}
          title={`${t.modeOutputs} (Ctrl+2)`}
          className={clsx(
            "flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-all duration-150",
            mode === "outputs"
              ? "bg-accent/18 text-text ring-1 ring-accent/50 shadow-[0_0_12px_rgb(124_92_255/0.18)]"
              : "text-muted hover:bg-panel-hover hover:text-text",
          )}
        >
          <Images size={13} className={mode === "outputs" ? "text-accent-hover" : ""} />
          <span className="truncate">{t.modeOutputs}</span>
          {typeof favoritesCount === "number" && favoritesCount > 0 && mode !== "outputs" && (
            <span className="rounded bg-amber-400/15 px-1 font-mono text-[9px] font-bold text-amber-300">
              {favoritesCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
