import type { AppLanguage, Spot } from "../../app/types";
import { dateFormat, formatWeekdayDateTime, localeFor } from "../../lib/dateFormat";

// The same rules as backend/src/routes/event_start.rs: the server sets an
// event's lifetime, the client only shows it.
export const EVENT_VISIBLE_AFTER_START_HOURS = 6;
export const MAX_EVENT_AHEAD_DAYS = 31;
// The server takes any start after publishing. The client asks for a minute
// more, so a slow upload is not refused.
export const MIN_EVENT_AHEAD_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type EventSpot = Pick<Spot, "isMeetup" | "meetupAt" | "meetupStartsAt"> & Partial<Pick<Spot, "expiresAt">>;

// Before the start had its own field, official posts wrote it into the text
// as an ISO time. Only that exact shape counts as a time; free text never does.
const ISO_START = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

const timeOf = (value?: string | null) => {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
};

const legacyStart = (text?: string | null) => {
  const value = text?.trim();
  return value && ISO_START.test(value) ? timeOf(value) : null;
};

/** When the event starts, in ms, or null for a post without a known start. */
export function eventStartOf(spot: EventSpot): number | null {
  if (!spot.isMeetup) return null;
  return timeOf(spot.meetupStartsAt) ?? legacyStart(spot.meetupAt);
}

/** The free text of an event: a note next to a start, or the old time text. */
export function eventNoteOf(spot: EventSpot): string | null {
  if (!spot.isMeetup) return null;
  const text = spot.meetupAt?.trim() || null;
  if (!text) return null;
  if (timeOf(spot.meetupStartsAt) === null && legacyStart(text) !== null) return null;
  return text;
}

const dayOffset = (time: number, now: number) => {
  const start = (value: number) => {
    const date = new Date(value);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  };
  return Math.round((start(time) - start(now)) / DAY_MS);
};

/**
 * The one form of an event's start: "dziś 18:00", "jutro 18:00", else
 * "sob. 21 lis, 18:00" ("Sat 21 Nov, 18:00"), always on a 24 hour clock.
 */
export function formatEventStart(time: number, language: AppLanguage, now: number): string {
  const locale = localeFor(language);
  const offset = dayOffset(time, now);
  if (offset !== 0 && offset !== 1) return formatWeekdayDateTime(time, locale);
  const days = language === "pl" ? ["dziś", "jutro"] : ["today", "tomorrow"];
  return `${days[offset]} ${dateFormat(locale, "time").format(time)}`;
}

const shortDate = (time: number, language: AppLanguage, now: number) => {
  const kind = new Date(time).getFullYear() === new Date(now).getFullYear() ? "date" : "dateYear";
  return dateFormat(localeFor(language), kind).format(time);
};

// On its start day a running event still reads "dziś 18:00"; from the next
// day on it is "od 20 lis", so a market that runs for weeks never reads as over.
const eventWhen = (start: number, language: AppLanguage, now: number) =>
  start <= now && dayOffset(start, now) < 0
    ? `${language === "pl" ? "od" : "since"} ${shortDate(start, language, now)}`
    : formatEventStart(start, language, now);

/** Everything a card says about when an event is, or null when nothing is known. */
export function eventWhenLabel(spot: EventSpot, language: AppLanguage, now: number): string | null {
  const start = eventStartOf(spot);
  const when = start === null ? null : eventWhen(start, language, now);
  return [when, eventNoteOf(spot)].filter(Boolean).join(" · ") || null;
}

/**
 * An event is over once its post has expired, so one shown after its end (the
 * author's own, a saved one) does not read as coming. A post without a known
 * end uses the server's default: 6 hours after the start.
 */
export function isPastEvent(spot: EventSpot, now: number): boolean {
  const start = eventStartOf(spot);
  if (start === null || start > now) return false;
  const end = timeOf(spot.expiresAt);
  return end !== null ? end <= now : now - start > EVENT_VISIBLE_AFTER_START_HOURS * HOUR_MS;
}

// An event has a start and no end. It counts as running from its start until
// its post expires, and for no longer than the server keeps a plain event up,
// so a market that runs for weeks reads as running only on its first hours.
const runningEndOf = (spot: EventSpot, start: number) =>
  Math.min(start + EVENT_VISIBLE_AFTER_START_HOURS * HOUR_MS, timeOf(spot.expiresAt) ?? Number.POSITIVE_INFINITY);

/** The event has started and is taken to be still on. */
export function isEventRunning(spot: EventSpot, now: number): boolean {
  const start = eventStartOf(spot);
  return start !== null && start <= now && now < runningEndOf(spot, start);
}

/** The next moment `isEventRunning` changes for this post, or null when it never will. */
export function nextEventRunningChange(spot: EventSpot, now: number): number | null {
  const start = eventStartOf(spot);
  if (start === null) return null;
  if (start > now) return start;
  const end = runningEndOf(spot, start);
  return end > now ? end : null;
}

/**
 * "Wydarzenie · jutro 18:00", "Wydarzenie · od 20 lis" while a started event
 * still runs, "Wydarzenie · było 13 lis" once it is over, or the bare label
 * when the event has no time. Only the stored start goes in the tag, so every
 * tag reads in one format and the interface language; an author's own time
 * text shows in the open post.
 */
export function eventTag(spot: EventSpot, label: string, language: AppLanguage, now: number) {
  const start = eventStartOf(spot);
  if (start === null) return label;
  if (isPastEvent(spot, now)) {
    return `${label} · ${language === "pl" ? "było" : "was"} ${shortDate(start, language, now)}`;
  }
  return `${label} · ${eventWhen(start, language, now)}`;
}

/** When the server will hide an event post that goes live at `liveAt`. */
export function eventExpiresAt(start: number, liveAt: number): number {
  return Math.min(start + EVENT_VISIBLE_AFTER_START_HOURS * HOUR_MS, liveAt + MAX_EVENT_AHEAD_DAYS * DAY_MS);
}

/**
 * The line under the picker: the usual "6 hours after the start", or, when the
 * 31 day limit ends the post sooner, the real moment and that reason. Nothing
 * for a start past the limit, which already shows its error.
 */
export function eventEndsLine(start: number, liveAt: number, language: AppLanguage): string | null {
  const copy = EVENT_TIME_COPY[language];
  const expires = eventExpiresAt(start, liveAt);
  if (expires <= start) return null;
  if (expires === start + EVENT_VISIBLE_AFTER_START_HOURS * HOUR_MS) return copy.endsAfterStart;
  return copy.endsAtLimit(formatWeekdayDateTime(expires, localeFor(language)));
}

export type EventStartProblem = "too_soon" | "before_publish" | "too_far";

/** Why the server would refuse this start for a post going live at `liveAt`. */
export function eventStartProblem(
  start: number,
  liveAt: number,
  scheduled: boolean,
): EventStartProblem | null {
  if (start - liveAt < MIN_EVENT_AHEAD_MS) return scheduled ? "before_publish" : "too_soon";
  if (start - liveAt > MAX_EVENT_AHEAD_DAYS * DAY_MS) return "too_far";
  return null;
}

export const EVENT_TIME_COPY: Record<
  AppLanguage,
  {
    when: string;
    today: string;
    tomorrow: string;
    saturday: string;
    other: string;
    endsAfterStart: string;
    endsAtLimit: (when: string) => string;
    needsMedia: string;
    oldText: (text: string) => string;
    replaceHint: string;
    problems: Record<EventStartProblem, string>;
  }
> = {
  pl: {
    when: "Kiedy",
    today: "Dziś 18:00",
    tomorrow: "Jutro 18:00",
    saturday: "W sobotę 18:00",
    other: "Inny termin…",
    endsAfterStart: `Wpis zniknie ${EVENT_VISIBLE_AFTER_START_HOURS} godz. po starcie.`,
    endsAtLimit: (when) => `Wpis zniknie ${when}, ${MAX_EVENT_AHEAD_DAYS} dni po publikacji.`,
    needsMedia: "Wydarzenie wymaga zdjęcia lub filmu.",
    oldText: (text) => `Wcześniej wpisano: ${text}`,
    replaceHint: "Ustaw godzinę, żeby go zastąpić.",
    problems: {
      too_soon: "Wybierz godzinę w przyszłości.",
      before_publish: "Wydarzenie musi zacząć się po publikacji wpisu.",
      too_far: `Wydarzenie może zacząć się najwyżej ${MAX_EVENT_AHEAD_DAYS} dni po publikacji.`,
    },
  },
  en: {
    when: "When",
    today: "Today 18:00",
    tomorrow: "Tomorrow 18:00",
    saturday: "Saturday 18:00",
    other: "Other…",
    endsAfterStart: `The post disappears ${EVENT_VISIBLE_AFTER_START_HOURS} h after the start.`,
    endsAtLimit: (when) => `The post disappears ${when}, ${MAX_EVENT_AHEAD_DAYS} days after publishing.`,
    needsMedia: "An event needs a photo or video.",
    oldText: (text) => `Written before: ${text}`,
    replaceHint: "Set a time to replace it.",
    problems: {
      too_soon: "Pick a time in the future.",
      before_publish: "The event must start after the post is published.",
      too_far: `An event can start up to ${MAX_EVENT_AHEAD_DAYS} days after publishing.`,
    },
  },
};
