import { parseCalendar, warsawWall, type CalendarEvent, type CalendarTask } from "./ics";

export const HORIZON_DAYS = 60;
// A daily rule that started years ago still ends within this many steps.
const MAX_STEPS = 5000;

export type HubEvent = {
  key: string;
  summary: string;
  // "HH:MM", or null for a whole-day event.
  time: string | null;
  endTime: string | null;
  location: string;
  repeats: boolean;
};

export type HubDay = { day: string; events: HubEvent[] };

// One cell of the month grid. Days of the neighbouring months fill the first
// and the last week.
export type MonthDay = HubDay & { inMonth: boolean };

export type HubTask = { uid: string; summary: string; due: string | null; overdue: boolean };

export type HubView = {
  today: string;
  events: CalendarEvent[];
  // The next events from today on, soonest first.
  upcoming: HubDay[];
  tasks: HubTask[];
  doneTasks: string[];
  // Events whose repeat rule could not be read: later dates are missing.
  unreadRepeats: string[];
};

const DAY_MS = 86_400_000;

// Wall-clock text as a UTC date, used only for calendar arithmetic.
const asDate = (wall: string) => new Date(wall.length === 10 ? `${wall}T00:00:00Z` : `${wall}:00Z`);
const asWall = (date: Date, withTime: boolean) => date.toISOString().slice(0, withTime ? 16 : 10);

export const addDays = (day: string, days: number) => asWall(new Date(asDate(day.slice(0, 10)).getTime() + days * DAY_MS), false);

const mondayOf = (date: Date) => {
  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return day - ((date.getUTCDay() + 6) % 7) * DAY_MS;
};

// Start times of an event from `from` to `to` (wall-clock text, inclusive).
export function occurrences(event: CalendarEvent, from: string, to: string): string[] {
  const rule = event.repeat;
  if (!rule) return event.start >= from && event.start <= to ? [event.start] : [];
  const first = asDate(event.start);
  const withTime = !event.allDay;
  const weekdays = rule.weekdays.length ? rule.weekdays : [first.getUTCDay()];
  const starts: string[] = [];
  let produced = 0;
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const at = new Date(first);
    if (rule.frequency === "daily") at.setUTCDate(first.getUTCDate() + step * rule.interval);
    else if (rule.frequency === "weekly") {
      at.setUTCDate(first.getUTCDate() + step);
      const week = Math.round((mondayOf(at) - mondayOf(first)) / (7 * DAY_MS));
      if (week % rule.interval !== 0 || !weekdays.includes(at.getUTCDay())) continue;
    } else {
      const months = step * rule.interval * (rule.frequency === "yearly" ? 12 : 1);
      at.setUTCDate(1);
      at.setUTCMonth(first.getUTCMonth() + months);
      at.setUTCDate(first.getUTCDate());
      // A month without that day (the 31st, 29 February) has no occurrence.
      if (at.getUTCDate() !== first.getUTCDate()) continue;
    }
    const wall = asWall(at, withTime);
    if (wall > to || (rule.until && wall > rule.until)) break;
    produced += 1;
    if (rule.count !== null && produced > rule.count) break;
    if (wall >= from && !event.excluded.includes(wall)) starts.push(wall);
  }
  return starts;
}

function hubEvent(event: CalendarEvent, start: string): HubEvent {
  const minutes = event.end && !event.allDay ? (asDate(event.end).getTime() - asDate(event.start).getTime()) / 60_000 : 0;
  const end = minutes > 0 ? asWall(new Date(asDate(start).getTime() + minutes * 60_000), true) : null;
  return {
    key: `${event.uid}/${start}`,
    summary: event.summary,
    time: event.allDay ? null : start.slice(11),
    // An end on another day would read as a time before the start.
    endTime: end && end.slice(0, 10) === start.slice(0, 10) ? end.slice(11) : null,
    location: event.location,
    repeats: Boolean(event.repeat) || event.repeatUnread,
  };
}

// Events of each day from `from` to `to` (days, inclusive). A whole-day event
// that covers several days is listed on each of them.
export function eventsByDay(events: CalendarEvent[], from: string, to: string): Map<string, HubEvent[]> {
  const byDay = new Map<string, HubEvent[]>();
  for (const event of events) {
    const lengthDays = event.allDay && event.end ? Math.max(1, (asDate(event.end).getTime() - asDate(event.start).getTime()) / DAY_MS) : 1;
    const first = event.allDay ? addDays(from, 1 - lengthDays) : from;
    for (const start of occurrences(event, first, event.allDay ? to : `${to}T23:59`)) {
      for (let offset = 0; offset < lengthDays; offset += 1) {
        const day = addDays(start, offset);
        if (day >= from && day <= to) byDay.set(day, [...(byDay.get(day) ?? []), hubEvent(event, start)]);
      }
    }
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "") || a.summary.localeCompare(b.summary, "pl"));
  }
  return byDay;
}

const sortedDays = (byDay: Map<string, HubEvent[]>): HubDay[] =>
  [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, events]) => ({ day, events }));

export const shiftMonth = (month: string, by: number) => {
  const at = asDate(`${month}-01`);
  at.setUTCMonth(at.getUTCMonth() + by);
  return asWall(at, false).slice(0, 7);
};

// Whole weeks, Monday first, that cover `month` ("YYYY-MM").
export function monthWeeks(events: CalendarEvent[], month: string): MonthDay[][] {
  const first = asWall(new Date(mondayOf(asDate(`${month}-01`))), false);
  const lastOfMonth = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const weekCount = Math.ceil((Math.round((asDate(lastOfMonth).getTime() - asDate(first).getTime()) / DAY_MS) + 1) / 7);
  const byDay = eventsByDay(events, first, addDays(first, weekCount * 7 - 1));
  return Array.from({ length: weekCount }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = addDays(first, week * 7 + weekday);
      return { day, inMonth: day.slice(0, 7) === month, events: byDay.get(day) ?? [] };
    }),
  );
}

function openTasks(tasks: CalendarTask[], today: string): HubTask[] {
  return tasks
    .filter((task) => !task.done)
    .map((task) => ({ uid: task.uid, summary: task.summary, due: task.due, overdue: task.due !== null && task.due < today }))
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.summary.localeCompare(b.summary, "pl"));
}

export function hubView(ics: string, now: Date): HubView {
  const calendar = parseCalendar(ics);
  const today = warsawWall(now).slice(0, 10);
  return {
    today,
    events: calendar.events,
    upcoming: sortedDays(eventsByDay(calendar.events, today, addDays(today, HORIZON_DAYS))),
    tasks: openTasks(calendar.tasks, today),
    doneTasks: calendar.tasks.filter((task) => task.done).map((task) => task.summary).sort((a, b) => a.localeCompare(b, "pl")),
    unreadRepeats: calendar.events.filter((event) => event.repeatUnread).map((event) => event.summary),
  };
}
