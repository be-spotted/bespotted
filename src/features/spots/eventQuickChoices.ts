import { addLocalDays, ceilToStep, DAY_MS, HOUR_MS, startOfLocalDay, withLocalTime } from "../../lib/dateTimeMath";
import { eventStartProblem, MAX_EVENT_AHEAD_DAYS, MIN_EVENT_AHEAD_MS } from "./eventTime";

const SATURDAY = 6;
const EVENT_HOUR = 18;
const MINUTE_STEP = 5;

export type EventQuickChoices = {
  today: number | null;
  tomorrow: number | null;
  saturday: number | null;
};

/**
 * The quick event times: today, tomorrow and the coming Saturday at 18:00.
 * Only times the server would take for a post going live at `liveAt` are
 * offered, and Saturday only when it is not already today or tomorrow.
 */
export function eventQuickChoices(now: number, liveAt: number): EventQuickChoices {
  const today = startOfLocalDay(now);
  const at = (days: number) => withLocalTime(addLocalDays(today, days).getTime(), EVENT_HOUR, 0);
  const fits = (time: number) =>
    time - liveAt >= MIN_EVENT_AHEAD_MS && time - liveAt <= MAX_EVENT_AHEAD_DAYS * DAY_MS;
  const toSaturday = (SATURDAY - today.getDay() + 7) % 7;
  const saturday = toSaturday >= 2 ? at(toSaturday) : null;
  const offer = (time: number | null) => (time !== null && fits(time) ? time : null);
  return { today: offer(at(0)), tomorrow: offer(at(1)), saturday: offer(saturday) };
}

/** The time an event gets when it is turned on: the first quick choice, or an hour after it goes live. */
export function defaultEventStart(now: number, liveAt: number): number {
  const choices = eventQuickChoices(now, liveAt);
  return choices.today ?? choices.tomorrow ?? ceilToStep(liveAt + HOUR_MS, MINUTE_STEP);
}

/** The problem with an event start, or null; a start kept from the post is never re-checked. */
export function eventFieldProblem(
  value: string | null,
  keptStart: number | null,
  liveAt: number,
  scheduled: boolean,
) {
  if (value === null) return null;
  const start = new Date(value).getTime();
  if (start === keptStart) return null;
  return eventStartProblem(start, liveAt, scheduled);
}
