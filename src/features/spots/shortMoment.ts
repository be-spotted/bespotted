import type { AppLanguage } from "../../app/types";
import { formatEventStart } from "./eventTime";

const widest = new Map<AppLanguage, string[]>();

/**
 * Every weekday with every month at a two digit day and hour, and the day
 * words: the widest texts formatEventStart can give, so a chip that shows it
 * can reserve its width.
 */
export function widestMoments(language: AppLanguage): string[] {
  let moments = widest.get(language);
  if (!moments) {
    const now = new Date(2026, 0, 1).getTime();
    const words = [now, now + 86_400_000].map((day) => formatEventStart(day + 20 * 3_600_000, language, now));
    const dates = Array.from({ length: 12 * 7 }, (_, index) => {
      const month = Math.floor(index / 7);
      return formatEventStart(new Date(2027, month, 21 + (index % 7), 20).getTime(), language, now);
    });
    moments = [...words, ...dates];
    widest.set(language, moments);
  }
  return moments;
}

/** "30 h" under two days, else whole days: never wider than a preset label. */
export function shortLength(hours: number, language: AppLanguage): string {
  if (hours < 48) return `${hours} h`;
  const days = Math.round(hours / 24);
  return language === "pl" ? `${days} dni` : `${days} days`;
}

/** The widest texts shortLength can give within the 31 day limit. */
export function widestLengths(language: AppLanguage): string[] {
  return ["47 h", shortLength(31 * 24, language)];
}
