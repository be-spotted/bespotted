import type { OperatorDayStats, OperatorStats } from "@shared/lib/api/types";

// The backend clamps the range to 1..60 days.
export const RANGES = [7, 14, 30, 60] as const;
export type Range = (typeof RANGES)[number];
export const DEFAULT_RANGE: Range = 14;
export const MAX_API_DAYS = 60;

// The previous period of the same length comes from the same request, so the
// panel asks for twice the range while the API allows it.
export const fetchDaysFor = (range: Range) => Math.min(range * 2, MAX_API_DAYS);

export type DayCount = keyof Omit<OperatorDayStats, "day">;

export type PeriodTotals = Record<DayCount, number>;

export type Comparison =
  | { kind: "none" }
  | { kind: "fromZero"; diff: number }
  | { kind: "flat" }
  | { kind: "up" | "down"; diff: number; ratio: number };

export const compare = (current: number, previous: number | null): Comparison => {
  if (previous === null) return { kind: "none" };
  if (current === previous) return { kind: "flat" };
  if (previous === 0) return { kind: "fromZero", diff: current };
  const diff = current - previous;
  return { kind: diff > 0 ? "up" : "down", diff, ratio: diff / previous };
};

const COUNTS: DayCount[] = ["newAccounts", "activeAccounts", "posts", "replies", "postsAnsweredInDay"];

export const totals = (days: readonly OperatorDayStats[]): PeriodTotals => {
  const result = Object.fromEntries(COUNTS.map((key) => [key, 0])) as PeriodTotals;
  for (const day of days) for (const key of COUNTS) result[key] += day[key];
  return result;
};

export const answeredShare = (period: PeriodTotals) =>
  period.posts > 0 ? period.postsAnsweredInDay / period.posts : null;

export type StatsView = {
  range: Range;
  // Oldest first, as the charts draw them.
  days: OperatorDayStats[];
  today: string | null;
  current: PeriodTotals;
  previous: PeriodTotals | null;
  accounts: number;
  activeLast7Days: number;
};

// The API returns days newest first; the first `range` rows are the selected
// period and the next `range` rows, when present, the one before it.
export function statsView(stats: OperatorStats, range: Range): StatsView {
  const newest = [...stats.days].sort((a, b) => b.day.localeCompare(a.day));
  const currentDays = newest.slice(0, range);
  const previousDays = newest.slice(range, range * 2);
  return {
    range,
    days: currentDays.reverse(),
    today: newest[0]?.day ?? null,
    current: totals(currentDays),
    previous: previousDays.length === range ? totals(previousDays) : null,
    accounts: stats.accounts,
    activeLast7Days: stats.activeLast7Days,
  };
}

export const isQuiet = (view: StatsView) =>
  view.days.every((day) => COUNTS.every((key) => day[key] === 0));
