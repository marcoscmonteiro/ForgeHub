export interface ParsedSearchDate {
  textQuery: string;
  dateFromYmd?: string;
  dateToYmd?: string;
  matchedTokens: string[];
}

export interface EffectiveDateRange {
  dateFromTs?: number;
  dateToTs?: number;
  fromYmd?: string;
  toYmd?: string;
  source: "none" | "preset" | "custom" | "search";
  spanDays?: number;
}

export function getBrowserTzOffsetMinutes(): number {
  return -new Date().getTimezoneOffset();
}

export function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isValidYmd(ymd: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function isValidYm(ym: string): boolean {
  const match = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!match) return false;
  const m = Number(match[2]);
  return m >= 1 && m <= 12;
}

export function monthRangeYmd(ym: string): { from: string; to: string } {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    from: `${yStr}-${mStr}-01`,
    to: `${yStr}-${mStr}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function yearRangeYmd(year: number): { from: string; to: string } {
  return {
    from: `${year}-01-01`,
    to: `${year}-12-31`,
  };
}

export function localDayStartTs(ymd: string): number | undefined {
  if (!isValidYmd(ymd)) return undefined;
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.floor(new Date(y, m - 1, d, 0, 0, 0, 0).getTime() / 1000);
}

export function localDayEndTs(ymd: string): number | undefined {
  if (!isValidYmd(ymd)) return undefined;
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.floor(new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime() / 1000) - 0.001;
}

function expandDateSpec(spec: string): { from: string; to: string } | null {
  if (/^\d{4}$/.test(spec)) {
    const y = Number(spec);
    if (y < 1970 || y > 2100) return null;
    return yearRangeYmd(y);
  }
  if (isValidYm(spec)) {
    return monthRangeYmd(spec);
  }
  if (isValidYmd(spec)) {
    return { from: spec, to: spec };
  }
  return null;
}

export function parseSearchDateQuery(rawQ: string): ParsedSearchDate {
  const trimmed = rawQ.trim();
  if (!trimmed) {
    return { textQuery: "", matchedTokens: [] };
  }

  const tokens = trimmed.split(/\s+/);
  const kept: string[] = [];
  const matchedTokens: string[] = [];
  let dateFromYmd: string | undefined;
  let dateToYmd: string | undefined;

  const mergeFrom = (ymd: string) => {
    dateFromYmd = !dateFromYmd || ymd > dateFromYmd ? ymd : dateFromYmd;
  };
  const mergeTo = (ymd: string) => {
    dateToYmd = !dateToYmd || ymd < dateToYmd ? ymd : dateToYmd;
  };

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (lower.startsWith("date:")) {
      const val = tok.slice(5);
      if (val.includes("..")) {
        const parts = val.split("..");
        if (parts.length === 2 && (parts[0] || parts[1])) {
          const left = parts[0] ? expandDateSpec(parts[0]) : null;
          const right = parts[1] ? expandDateSpec(parts[1]) : null;
          if ((!parts[0] || left) && (!parts[1] || right)) {
            if (left) mergeFrom(left.from);
            if (right) mergeTo(right.to);
            matchedTokens.push(tok);
            continue;
          }
        }
      } else {
        const exact = expandDateSpec(val);
        if (exact) {
          mergeFrom(exact.from);
          mergeTo(exact.to);
          matchedTokens.push(tok);
          continue;
        }
      }
    } else if (lower.startsWith("after:")) {
      const spec = expandDateSpec(tok.slice(6));
      if (spec) {
        mergeFrom(spec.from);
        matchedTokens.push(tok);
        continue;
      }
    } else if (lower.startsWith("before:")) {
      const spec = expandDateSpec(tok.slice(7));
      if (spec) {
        mergeTo(spec.to);
        matchedTokens.push(tok);
        continue;
      }
    }
    kept.push(tok);
  }

  if (dateFromYmd && dateToYmd && dateFromYmd > dateToYmd) {
    const tmp = dateFromYmd;
    dateFromYmd = dateToYmd;
    dateToYmd = tmp;
  }

  return {
    textQuery: kept.join(" "),
    dateFromYmd,
    dateToYmd,
    matchedTokens,
  };
}

export function stripSearchDateTokens(rawQ: string): string {
  return parseSearchDateQuery(rawQ).textQuery;
}

function diffDaysInclusive(fromYmd: string, toYmd: string): number | undefined {
  if (!isValidYmd(fromYmd) || !isValidYmd(toYmd)) return undefined;
  const [y1, m1, d1] = fromYmd.split("-").map(Number);
  const [y2, m2, d2] = toYmd.split("-").map(Number);
  const start = Date.UTC(y1, m1 - 1, d1);
  const end = Date.UTC(y2, m2 - 1, d2);
  return Math.max(1, Math.round((end - start) / 86400_000) + 1);
}

export function resolveEffectiveDateRange(
  filters: { datePreset: string; dateFrom?: string; dateTo?: string },
  parsedSearch: ParsedSearchDate
): EffectiveDateRange {
  if (parsedSearch.matchedTokens.length > 0) {
    const fromYmd = parsedSearch.dateFromYmd;
    const toYmd = parsedSearch.dateToYmd;
    return {
      source: "search",
      fromYmd,
      toYmd,
      dateFromTs: fromYmd ? localDayStartTs(fromYmd) : undefined,
      dateToTs: toYmd ? localDayEndTs(toYmd) : undefined,
      spanDays: fromYmd && toYmd ? diffDaysInclusive(fromYmd, toYmd) : undefined,
    };
  }

  if (filters.datePreset === "custom") {
    let fromYmd = filters.dateFrom && isValidYmd(filters.dateFrom) ? filters.dateFrom : undefined;
    let toYmd = filters.dateTo && isValidYmd(filters.dateTo) ? filters.dateTo : undefined;
    if (fromYmd || toYmd) {
      if (fromYmd && toYmd && fromYmd > toYmd) {
        [fromYmd, toYmd] = [toYmd, fromYmd];
      }
      return {
        source: "custom",
        fromYmd,
        toYmd,
        dateFromTs: fromYmd ? localDayStartTs(fromYmd) : undefined,
        dateToTs: toYmd ? localDayEndTs(toYmd) : undefined,
        spanDays: fromYmd && toYmd ? diffDaysInclusive(fromYmd, toYmd) : undefined,
      };
    }
  }

  if (filters.datePreset === "today") {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return {
      source: "preset",
      dateFromTs: Math.floor(d.getTime() / 1000),
      spanDays: 1,
    };
  }
  if (filters.datePreset === "7d") {
    return {
      source: "preset",
      dateFromTs: Math.floor(Date.now() / 1000) - 7 * 86400,
      spanDays: 7,
    };
  }
  if (filters.datePreset === "30d") {
    return {
      source: "preset",
      dateFromTs: Math.floor(Date.now() / 1000) - 30 * 86400,
      spanDays: 30,
    };
  }

  return { source: "none" };
}

export function detectSelectedPeriod(
  fromYmd?: string,
  toYmd?: string
): { year?: number; month?: string; day?: string } {
  if (!fromYmd || !toYmd) return {};
  if (!isValidYmd(fromYmd) || !isValidYmd(toYmd)) return {};
  if (fromYmd === toYmd) {
    return {
      year: Number(fromYmd.slice(0, 4)),
      month: fromYmd.slice(0, 7),
      day: fromYmd,
    };
  }
  const ym = fromYmd.slice(0, 7);
  if (toYmd.slice(0, 7) === ym) {
    const mRange = monthRangeYmd(ym);
    if (fromYmd === mRange.from && toYmd === mRange.to) {
      return { year: Number(ym.slice(0, 4)), month: ym };
    }
  }
  const yr = Number(fromYmd.slice(0, 4));
  const yRange = yearRangeYmd(yr);
  if (fromYmd === yRange.from && toYmd === yRange.to) {
    return { year: yr };
  }
  return {};
}

export function formatMonthShort(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return new Intl.DateTimeFormat(undefined, { month: "short" }).format(new Date(y, m - 1, 1));
}

export function formatMonthYear(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }).format(
    new Date(y, m - 1, 1)
  );
}

export function formatDateRangeLabel(fromYmd?: string, toYmd?: string): string {
  const period = detectSelectedPeriod(fromYmd, toYmd);
  if (period.day) {
    const [y, m, d] = period.day.split("-").map(Number);
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(y, m - 1, d));
  }
  if (period.month) {
    return formatMonthYear(period.month);
  }
  if (period.year !== undefined) {
    return String(period.year);
  }
  if (fromYmd && toYmd) {
    return `${fromYmd} → ${toYmd}`;
  }
  if (fromYmd) {
    return `≥ ${fromYmd}`;
  }
  if (toYmd) {
    return `≤ ${toYmd}`;
  }
  return "";
}
