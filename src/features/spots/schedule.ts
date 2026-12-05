import type { AppLanguage } from "../../app/types";
import { formatWeekdayDateTime, localeFor } from "../../lib/dateFormat";

// The server takes 1 minute to 31 days ahead. The client asks for a little
// more room, so a slow upload or a clock a few seconds off is not refused.
export const MIN_SCHEDULE_AHEAD_MS = 2 * 60_000;
export const MAX_SCHEDULE_AHEAD_DAYS = 31;
export const MAX_SCHEDULE_AHEAD_MS = MAX_SCHEDULE_AHEAD_DAYS * 24 * 3_600_000 - 60_000;

export type PublishAtProblem = "invalid" | "too_soon" | "too_far";

export function publishAtProblem(
  publishAt: string,
  now: number,
): PublishAtProblem | null {
  const time = new Date(publishAt).getTime();
  if (!Number.isFinite(time)) return "invalid";
  if (time - now < MIN_SCHEDULE_AHEAD_MS) return "too_soon";
  if (time - now > MAX_SCHEDULE_AHEAD_MS) return "too_far";
  return null;
}

/** The next full hour that is at least half an hour away. */
export function defaultPublishAt(now: number): string {
  const date = new Date(now + 30 * 60_000);
  date.setMinutes(0, 0, 0);
  date.setHours(date.getHours() + 1);
  return date.toISOString();
}

export function formatPublishAt(publishAt: string, language: AppLanguage) {
  return formatWeekdayDateTime(publishAt, localeFor(language));
}

export const SCHEDULE_COPY: Record<
  AppLanguage,
  {
    toggle: string;
    toggleHelp: string;
    timeLabel: string;
    submit: string;
    submitting: string;
    scheduled: (when: string) => string;
    problems: Record<PublishAtProblem, string>;
    listTitle: string;
    listHelp: string;
    publishesAt: (when: string) => string;
    awaitingCheck: string;
    anonymous: string;
    cancel: string;
    cancelTitle: string;
    cancelBody: string;
    cancelConfirm: string;
    keep: string;
    cancelled: string;
    alreadyPublished: string;
    cancelFailed: string;
    loadFailed: string;
    retry: string;
  }
> = {
  pl: {
    toggle: "Opublikuj później",
    toggleHelp: "Wpis pojawi się sam o wybranej godzinie.",
    timeLabel: "Data i godzina publikacji",
    submit: "Zaplanuj",
    submitting: "Planujemy…",
    scheduled: (when) =>
      `Wpis zaplanowany na ${when}. Znajdziesz go w swoim profilu.`,
    problems: {
      invalid: "Wybierz datę i godzinę publikacji.",
      too_soon: "Wybierz czas co najmniej kilka minut od teraz.",
      too_far: `Wpis można zaplanować najwyżej ${MAX_SCHEDULE_AHEAD_DAYS} dni do przodu.`,
    },
    listTitle: "Zaplanowane",
    listHelp: "Te wpisy widzisz tylko ty, dopóki się nie opublikują.",
    publishesAt: (when) => `Publikacja: ${when}`,
    awaitingCheck: "Czeka na sprawdzenie",
    anonymous: "anonimowo",
    cancel: "Anuluj",
    cancelTitle: "Anulować zaplanowany wpis?",
    cancelBody: "Wpis i dodane do niego media zostaną usunięte.",
    cancelConfirm: "Anuluj wpis",
    keep: "Zostaw",
    cancelled: "Zaplanowany wpis anulowano.",
    alreadyPublished: "Ten wpis już się opublikował. Możesz go usunąć z profilu.",
    cancelFailed: "Nie udało się anulować wpisu.",
    loadFailed: "Nie udało się wczytać zaplanowanych wpisów.",
    retry: "Spróbuj ponownie",
  },
  en: {
    toggle: "Publish later",
    toggleHelp: "The post goes live by itself at the time you pick.",
    timeLabel: "Publish date and time",
    submit: "Schedule",
    submitting: "Scheduling…",
    scheduled: (when) =>
      `Post scheduled for ${when}. You can find it on your profile.`,
    problems: {
      invalid: "Pick a publish date and time.",
      too_soon: "Pick a time at least a few minutes from now.",
      too_far: `A post can be scheduled up to ${MAX_SCHEDULE_AHEAD_DAYS} days ahead.`,
    },
    listTitle: "Scheduled",
    listHelp: "Only you see these posts until they are published.",
    publishesAt: (when) => `Publishes: ${when}`,
    awaitingCheck: "Waiting for a check",
    anonymous: "anonymous",
    cancel: "Cancel",
    cancelTitle: "Cancel the scheduled post?",
    cancelBody: "The post and its media will be removed.",
    cancelConfirm: "Cancel post",
    keep: "Keep",
    cancelled: "Scheduled post cancelled.",
    alreadyPublished: "This post was already published. You can delete it from your profile.",
    cancelFailed: "Could not cancel the post.",
    loadFailed: "Could not load your scheduled posts.",
    retry: "Try again",
  },
};
