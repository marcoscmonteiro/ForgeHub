import clsx from "clsx";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LibraryTimelineResponse } from "../api";
import { useT } from "../i18n";
import {
  detectSelectedPeriod,
  formatMonthShort,
  formatMonthYear,
  monthRangeYmd,
  yearRangeYmd,
} from "../utils/libraryDates";

interface Props {
  timeline: LibraryTimelineResponse | null;
  loading?: boolean;
  activeFromYmd?: string;
  activeToYmd?: string;
  hasActiveDateFilter: boolean;
  onSelectRange: (fromYmd: string, toYmd: string) => void;
  onClearDate: () => void;
}

export default function DateTimelineBar({
  timeline,
  loading = false,
  activeFromYmd,
  activeToYmd,
  hasActiveDateFilter,
  onSelectRange,
  onClearDate,
}: Props) {
  const t = useT();
  const years = timeline?.years ?? [];
  const selectedPeriod = useMemo(
    () => detectSelectedPeriod(activeFromYmd, activeToYmd),
    [activeFromYmd, activeToYmd]
  );

  const [focusedYear, setFocusedYear] = useState<number | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const [calMode, setCalMode] = useState<"day" | "range">("day");
  const [pendingStart, setPendingStart] = useState<string | null>(null);
  const [calMonth, setCalMonth] = useState<string>("");
  const popoverWrapRef = useRef<HTMLDivElement | null>(null);

  // Build quick lookup structures from sparse timeline
  const { allActiveMonths, monthCountMap, dayCountMap } = useMemo(() => {
    const monthsList: Array<{ month: string; count: number }> = [];
    const mMap = new Map<string, number>();
    const dMap = new Map<string, number>();
    for (const yr of years) {
      for (const mo of yr.months) {
        monthsList.push({ month: mo.month, count: mo.count });
        mMap.set(mo.month, mo.count);
        for (const dy of mo.days) {
          dMap.set(dy.day, dy.count);
        }
      }
    }
    return {
      allActiveMonths: monthsList,
      monthCountMap: mMap,
      dayCountMap: dMap,
    };
  }, [years]);

  // Keep focusedYear synchronized with selection or available years
  useEffect(() => {
    if (years.length === 0) {
      setFocusedYear(null);
      return;
    }
    if (selectedPeriod.year !== undefined && years.some((y) => y.year === selectedPeriod.year)) {
      setFocusedYear(selectedPeriod.year);
      return;
    }
    setFocusedYear((prev) => {
      if (prev !== null && years.some((y) => y.year === prev)) return prev;
      return years[0].year;
    });
  }, [years, selectedPeriod.year]);

  // Keep calendar month synchronized when opened or timeline updates
  useEffect(() => {
    if (allActiveMonths.length === 0) {
      setCalMonth("");
      return;
    }
    if (selectedPeriod.month && monthCountMap.has(selectedPeriod.month)) {
      setCalMonth(selectedPeriod.month);
      return;
    }
    setCalMonth((prev) => {
      if (prev && monthCountMap.has(prev)) return prev;
      return allActiveMonths[0].month;
    });
  }, [allActiveMonths, monthCountMap, selectedPeriod.month]);

  useEffect(() => {
    if (!calOpen) {
      setPendingStart(null);
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (popoverWrapRef.current && !popoverWrapRef.current.contains(e.target as Node)) {
        setCalOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setCalOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [calOpen]);

  const focusedYearObj = useMemo(
    () => years.find((y) => y.year === focusedYear) ?? years[0] ?? null,
    [years, focusedYear]
  );

  const weekdayLabels = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(undefined, { weekday: "narrow" });
    // 2023-01-01 is Sunday
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2023, 0, 1 + i)));
  }, []);

  const calendarCells = useMemo(() => {
    if (!calMonth) return [];
    const [yStr, mStr] = calMonth.split("-");
    const y = Number(yStr);
    const m = Number(mStr);
    if (!y || !m) return [];
    const firstWeekday = new Date(y, m - 1, 1).getDay();
    const daysInMonth = new Date(y, m, 0).getDate();
    const cells: Array<{ dayNum: number; ymd: string; count: number } | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${yStr}-${mStr}-${String(d).padStart(2, "0")}`;
      cells.push({ dayNum: d, ymd, count: dayCountMap.get(ymd) ?? 0 });
    }
    return cells;
  }, [calMonth, dayCountMap]);

  const activeMonthIdx = useMemo(
    () => allActiveMonths.findIndex((m) => m.month === calMonth),
    [allActiveMonths, calMonth]
  );

  function handleDayClick(ymd: string, e: React.MouseEvent) {
    if (calMode === "range") {
      if (!pendingStart) {
        setPendingStart(ymd);
        return;
      }
      const [lo, hi] = pendingStart <= ymd ? [pendingStart, ymd] : [ymd, pendingStart];
      setPendingStart(null);
      onSelectRange(lo, hi);
      setCalOpen(false);
      return;
    }
    if (e.shiftKey && selectedPeriod.day) {
      const [lo, hi] = selectedPeriod.day <= ymd ? [selectedPeriod.day, ymd] : [ymd, selectedPeriod.day];
      onSelectRange(lo, hi);
      setCalOpen(false);
      return;
    }
    if (selectedPeriod.day === ymd) {
      onClearDate();
      setCalOpen(false);
      return;
    }
    onSelectRange(ymd, ymd);
    setCalOpen(false);
  }

  function isDayHighlighted(ymd: string): "selected" | "inRange" | "pending" | null {
    if (pendingStart === ymd) return "pending";
    if (activeFromYmd && activeToYmd) {
      if (ymd === activeFromYmd || ymd === activeToYmd) return "selected";
      if (ymd > activeFromYmd && ymd < activeToYmd) return "inRange";
    } else if (activeFromYmd && ymd >= activeFromYmd) {
      return ymd === activeFromYmd ? "selected" : "inRange";
    } else if (activeToYmd && ymd <= activeToYmd) {
      return ymd === activeToYmd ? "selected" : "inRange";
    }
    return null;
  }

  return (
    <div
      data-no-marquee="true"
      className="relative flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-bg-elev/50 px-5 py-2 text-[11px]"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onClearDate}
          className={clsx(
            "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium transition-colors",
            !hasActiveDateFilter
              ? "border-accent/60 bg-accent/18 text-accent-hover"
              : "border-border bg-panel/70 text-muted hover:border-border-strong hover:text-text"
          )}
        >
          <span>{t.libraryTimelineAllDates}</span>
          {timeline !== null && (
            <span className="font-mono text-[9px] text-faint">{timeline.total}</span>
          )}
        </button>

        {years.length === 0 ? (
          <span className="px-1 text-[11px] italic text-faint">
            {loading ? t.loadingMore : t.libraryTimelineNoDates}
          </span>
        ) : (
          <>
            <span className="mx-0.5 h-3.5 w-px bg-border" />
            <div className="flex flex-wrap items-center gap-1">
              {years.map((yr) => {
                const isExactYear =
                  selectedPeriod.year === yr.year &&
                  selectedPeriod.month === undefined &&
                  selectedPeriod.day === undefined;
                const isFocused = focusedYearObj?.year === yr.year;
                return (
                  <button
                    key={yr.year}
                    type="button"
                    onClick={() => {
                      setFocusedYear(yr.year);
                      if (isExactYear) {
                        onClearDate();
                      } else {
                        const r = yearRangeYmd(yr.year);
                        onSelectRange(r.from, r.to);
                      }
                    }}
                    className={clsx(
                      "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium transition-colors",
                      isExactYear
                        ? "border-accent/60 bg-accent/18 text-accent-hover"
                        : isFocused
                          ? "border-border-strong bg-panel text-text"
                          : "border-border bg-panel/50 text-muted hover:border-border-strong hover:text-text"
                    )}
                  >
                    <span>{yr.year}</span>
                    <span className="font-mono text-[9px] text-faint">{yr.count}</span>
                  </button>
                );
              })}
            </div>

            {focusedYearObj && focusedYearObj.months.length > 0 && (
              <>
                <span className="mx-0.5 h-3.5 w-px bg-border" />
                <div className="flex flex-wrap items-center gap-1">
                  {focusedYearObj.months.map((mo) => {
                    const isExactMonth =
                      selectedPeriod.month === mo.month && selectedPeriod.day === undefined;
                    const containsSelectedDay =
                      selectedPeriod.day !== undefined &&
                      selectedPeriod.day.startsWith(mo.month);
                    return (
                      <button
                        key={mo.month}
                        type="button"
                        onClick={() => {
                          if (isExactMonth) {
                            if (years.length > 1) {
                              const r = yearRangeYmd(focusedYearObj.year);
                              onSelectRange(r.from, r.to);
                            } else {
                              onClearDate();
                            }
                          } else {
                            const r = monthRangeYmd(mo.month);
                            onSelectRange(r.from, r.to);
                          }
                        }}
                        className={clsx(
                          "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 transition-colors",
                          isExactMonth || containsSelectedDay
                            ? "border-accent/60 bg-accent/18 font-medium text-accent-hover"
                            : "border-border/80 bg-panel/40 text-muted hover:border-border-strong hover:text-text"
                        )}
                      >
                        <span className="capitalize">{formatMonthShort(mo.month)}</span>
                        <span className="font-mono text-[9px] text-faint">{mo.count}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* Activity Calendar Popover Trigger */}
      {allActiveMonths.length > 0 && (
        <div ref={popoverWrapRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setCalOpen((v) => !v)}
            aria-expanded={calOpen}
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
              calOpen || selectedPeriod.day
                ? "border-accent/60 bg-accent/15 text-accent-hover"
                : "border-border bg-panel text-muted hover:border-border-strong hover:text-text"
            )}
          >
            <Calendar size={12} />
            <span>{t.libraryTimelineCalendar}</span>
          </button>

          {calOpen && (
            <div className="absolute right-0 top-full z-30 mt-1.5 w-[280px] rounded-xl border border-border-strong bg-panel p-3 shadow-[var(--shadow-panel)]">
              {/* Month selector (only non-empty months) */}
              <div className="mb-2 flex items-center justify-between gap-1">
                <button
                  type="button"
                  title={t.libraryTimelinePrevMonth}
                  disabled={activeMonthIdx < 0 || activeMonthIdx >= allActiveMonths.length - 1}
                  onClick={() => {
                    if (activeMonthIdx >= 0 && activeMonthIdx < allActiveMonths.length - 1) {
                      setCalMonth(allActiveMonths[activeMonthIdx + 1].month);
                    }
                  }}
                  className="rounded-md border border-border p-1 text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-35"
                >
                  <ChevronLeft size={13} />
                </button>

                <select
                  value={calMonth}
                  onChange={(e) => setCalMonth(e.target.value)}
                  className="min-w-0 flex-1 rounded-md border border-border bg-bg-elev px-2 py-1 text-center text-[11px] font-semibold capitalize text-text outline-none focus:border-accent/60"
                >
                  {allActiveMonths.map((m) => (
                    <option key={m.month} value={m.month}>
                      {formatMonthYear(m.month)} ({m.count})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  title={t.libraryTimelineNextMonth}
                  disabled={activeMonthIdx <= 0}
                  onClick={() => {
                    if (activeMonthIdx > 0) {
                      setCalMonth(allActiveMonths[activeMonthIdx - 1].month);
                    }
                  }}
                  className="rounded-md border border-border p-1 text-muted transition-colors hover:border-border-strong hover:text-text disabled:opacity-35"
                >
                  <ChevronRight size={13} />
                </button>
              </div>

              {/* Day / Range mode + Filter full month */}
              <div className="mb-2 flex items-center justify-between gap-1.5">
                <div className="inline-flex rounded-md border border-border bg-bg-elev p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCalMode("day");
                      setPendingStart(null);
                    }}
                    className={clsx(
                      "rounded px-2 py-0.5 text-[10px] font-medium transition-colors",
                      calMode === "day"
                        ? "bg-accent/20 text-accent-hover"
                        : "text-muted hover:text-text"
                    )}
                  >
                    {t.libraryTimelineModeDay}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCalMode("range");
                      setPendingStart(null);
                    }}
                    className={clsx(
                      "rounded px-2 py-0.5 text-[10px] font-medium transition-colors",
                      calMode === "range"
                        ? "bg-accent/20 text-accent-hover"
                        : "text-muted hover:text-text"
                    )}
                  >
                    {t.libraryTimelineModeRange}
                  </button>
                </div>

                {calMonth && (
                  <button
                    type="button"
                    onClick={() => {
                      const r = monthRangeYmd(calMonth);
                      onSelectRange(r.from, r.to);
                      setCalOpen(false);
                    }}
                    className="rounded-md border border-border bg-bg-elev px-2 py-0.5 text-[10px] font-medium text-muted transition-colors hover:border-accent/50 hover:text-text"
                  >
                    {t.libraryTimelineFilterMonth} ({monthCountMap.get(calMonth) ?? 0})
                  </button>
                )}
              </div>

              {calMode === "range" && (
                <div className="mb-2 text-[10px] text-accent-hover">
                  {pendingStart
                    ? `${pendingStart} → …`
                    : t.libraryTimelineRangeHint}
                </div>
              )}

              {/* Weekday headers */}
              <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[9px] font-semibold uppercase text-faint">
                {weekdayLabels.map((lbl, idx) => (
                  <div key={idx}>{lbl}</div>
                ))}
              </div>

              {/* Day cells */}
              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell, idx) => {
                  if (!cell) return <div key={`empty-${idx}`} />;
                  const highlight = isDayHighlighted(cell.ymd);
                  const hasItems = cell.count > 0;
                  return (
                    <button
                      key={cell.ymd}
                      type="button"
                      onClick={(e) => handleDayClick(cell.ymd, e)}
                      title={hasItems ? `${cell.ymd} · ${cell.count}` : cell.ymd}
                      className={clsx(
                        "relative flex h-8 flex-col items-center justify-center rounded-md text-[11px] tabular-nums transition-colors",
                        highlight === "selected" || highlight === "pending"
                          ? "bg-accent/25 font-semibold text-accent-hover ring-1 ring-accent/70"
                          : highlight === "inRange"
                            ? "bg-accent/12 font-medium text-text"
                            : hasItems
                              ? "bg-bg-elev/80 font-medium text-text hover:bg-panel-hover hover:ring-1 hover:ring-border-strong"
                              : "text-faint/35 hover:bg-bg-elev/30 hover:text-muted"
                      )}
                    >
                      <span>{cell.dayNum}</span>
                      {hasItems && (
                        <span
                          className={clsx(
                            "mt-0.5 h-1 rounded-full",
                            cell.count >= 10
                              ? "w-3 bg-accent"
                              : cell.count >= 3
                                ? "w-2 bg-accent/80"
                                : "w-1 bg-accent/55"
                          )}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {hasActiveDateFilter && (
                <div className="mt-2.5 flex justify-end border-t border-border/60 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClearDate();
                      setCalOpen(false);
                    }}
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium text-muted transition-colors hover:bg-panel-hover hover:text-text"
                  >
                    <X size={10} />
                    <span>{t.libraryClearFilters}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
