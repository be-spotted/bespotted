// Calendar and clock maths for the date and time picker, all in the browser's
// own zone. Days are local midnights built from year, month and day, so a
// daylight saving change never shifts a day by an hour.

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export type TimeRange = { min: number; max: number };

export function startOfLocalDay(time: number): Date {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addLocalDays(day: Date, count: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + count);
}

export function isSameLocalDay(a: number | Date, b: number | Date): boolean {
  const left = new Date(a);
  const right = new Date(b);
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

/** The same local hour and minute on another day. */
export function withLocalDay(time: number, day: Date): number {
  const date = new Date(time);
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    date.getHours(),
    date.getMinutes(),
  ).getTime();
}

/** The same local day at another hour and minute. */
export function withLocalTime(time: number, hours: number, minutes: number): number {
  const date = new Date(time);
  date.setHours(hours, minutes, 0, 0);
  return date.getTime();
}

/** The first moment on the minute grid at or after `time`. */
export function ceilToStep(time: number, step: number): number {
  const date = new Date(time);
  const exact = date.getSeconds() === 0 && date.getMilliseconds() === 0;
  const minutes = date.getMinutes();
  if (exact && minutes % step === 0) return time;
  date.setMinutes(Math.floor(minutes / step) * step + step, 0, 0);
  return date.getTime();
}

/** The last moment on the minute grid at or before `time`. */
export function floorToStep(time: number, step: number): number {
  const date = new Date(time);
  date.setMinutes(Math.floor(date.getMinutes() / step) * step, 0, 0);
  return date.getTime();
}

/** The range narrowed to the times the picker can offer. */
export function steppedRange({ min, max }: TimeRange, step: number): TimeRange {
  return { min: ceilToStep(min, step), max: floorToStep(max, step) };
}

export function clampTime(time: number, { min, max }: TimeRange): number {
  return Math.min(Math.max(time, min), max);
}

/** A day can be picked when any moment of it lies in the range. */
export function isDayInRange(day: Date, { min, max }: TimeRange): boolean {
  return day.getTime() <= max && addLocalDays(day, 1).getTime() > min;
}

/** Picks another day and keeps the hour, moved into the range when it falls out. */
export function pickDay(time: number, day: Date, range: TimeRange): number {
  return clampTime(withLocalDay(time, day), range);
}

/** The next or previous grid value of an hour or minute field, wrapping like a clock. */
export function stepClockField(value: number, direction: 1 | -1, size: number, step = 1): number {
  const moved =
    direction > 0
      ? Math.floor(value / step) * step + step
      : Math.ceil(value / step) * step - step;
  return ((moved % size) + size) % size;
}

/** Year and month as one number, to compare and step months. */
export const monthIndex = (date: Date) => date.getFullYear() * 12 + date.getMonth();

export function monthStart(index: number): Date {
  return new Date(Math.floor(index / 12), index % 12, 1);
}

/** Every month fits in six weeks, so a calendar of six rows never changes height. */
export const MONTH_ROWS = 6;

/**
 * The weeks shown for a month: always six rows of seven local midnights, days
 * of the months around filling the rest. `weekStart` is a JS day number: 0 is
 * Sunday, 1 is Monday.
 */
export function monthWeeks(index: number, weekStart: number): Date[][] {
  const first = monthStart(index);
  const lead = (first.getDay() - weekStart + 7) % 7;
  return Array.from({ length: MONTH_ROWS }, (_, row) =>
    Array.from({ length: 7 }, (_, column) => addLocalDays(first, row * 7 + column - lead)),
  );
}

export type ClockField = "hour" | "minute";

export const CLOCK_SIZE: Record<ClockField, number> = { hour: 24, minute: 60 };

// A first digit above these cannot start a two digit value, so it is complete.
const LAST_FIRST_DIGIT: Record<ClockField, number> = { hour: 2, minute: 5 };

/**
 * The value typed digits set, or null while more digits may follow or the
 * value is out of range. "1" waits for a second digit, so "10" sets 10; "3"
 * cannot grow into an hour and sets 3 at once.
 */
export function typedClockValue(field: ClockField, digits: string): number | null {
  if (!/^\d{1,2}$/.test(digits)) return null;
  const number = Number(digits);
  const complete = digits.length === 2 || number > LAST_FIRST_DIGIT[field];
  return complete && number < CLOCK_SIZE[field] ? number : null;
}
