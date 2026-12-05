import type { AppLanguage } from "../app/types";

const time: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
const date: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };

const KIND_OPTIONS = {
  date,
  dateYear: { ...date, year: "numeric" },
  time,
  dateTime: { ...date, ...time },
  dateTimeYear: { ...date, year: "numeric", ...time },
  dateLongTime: { day: "numeric", month: "long", ...time },
  weekdayShort: { weekday: "short" },
  monthYear: { month: "long", year: "numeric" },
  weekdayDayMonth: { weekday: "long", day: "numeric", month: "long" },
  weekdayNarrow: { weekday: "narrow" },
  weekdayLong: { weekday: "long" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

export type DateFormatKind = keyof typeof KIND_OPTIONS;

/** English reads day before month, as in the rest of Europe. */
export const localeFor = (language: AppLanguage) => (language === "pl" ? "pl-PL" : "en-GB");

// Building an Intl.DateTimeFormat is slow, and feed rows, map notes and cards
// ask for hundreds of dates while the map zooms.
const formats = new Map<string, Intl.DateTimeFormat>();

export function dateFormat(locale: string, kind: DateFormatKind): Intl.DateTimeFormat {
  const key = `${locale}|${kind}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, KIND_OPTIONS[kind]);
    formats.set(key, format);
  }
  return format;
}

/** The value in the given kind, or "" when it is not a date. */
export function formatDate(value: Date | number | string, locale: string, kind: DateFormatKind): string {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return dateFormat(locale, kind).format(parsed);
}

/**
 * "Sat 21 Nov, 18:00" or "sob. 21 lis, 18:00": the one long form of a moment.
 * Built from parts because pl-PL puts a second comma after the weekday.
 */
export function formatWeekdayDateTime(value: Date | number | string, locale: string): string {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const weekday = dateFormat(locale, "weekdayShort").format(parsed);
  return `${weekday} ${dateFormat(locale, "date").format(parsed)}, ${dateFormat(locale, "time").format(parsed)}`;
}

/** "now", "5 min", "3h", then the short date. */
export function formatRelativeAge(
  value: number,
  now: number,
  locale: string,
  labels: { now: string; hoursSuffix: string },
): string {
  if (!Number.isFinite(value)) return "";
  const minutes = Math.max(0, Math.floor((now - value) / 60000));
  if (minutes < 1) return labels.now;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}${labels.hoursSuffix}`;
  return dateFormat(locale, "date").format(value);
}

/** "12 Nov, 20:55", with the year ("12 Nov 2025, 20:55") only when it is not this year's. */
export function formatDateTime(value: Date | number | string, locale: string, now: number): string {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const thisYear = parsed.getFullYear() === new Date(now).getFullYear();
  return dateFormat(locale, thisYear ? "dateTime" : "dateTimeYear").format(parsed);
}
