// Reads the iCalendar text the backend passes on. Times are kept as Warsaw
// wall-clock text ("YYYY-MM-DD" for a whole day, "YYYY-MM-DDTHH:MM" for a
// time), because the owner plans in Warsaw time and wall-clock text compares
// and sorts as plain strings.

export type Frequency = "daily" | "weekly" | "monthly" | "yearly";

export type RepeatRule = {
  frequency: Frequency;
  interval: number;
  // Wall-clock text, inclusive.
  until: string | null;
  count: number | null;
  // Weekdays of a weekly rule, 0 is Sunday. Empty means the start's weekday.
  weekdays: number[];
};

export type CalendarEvent = {
  uid: string;
  summary: string;
  start: string;
  // Exclusive for a whole-day event, as iCalendar has it.
  end: string | null;
  allDay: boolean;
  location: string;
  repeat: RepeatRule | null;
  // A rule this reader cannot expand: only the first date is known.
  repeatUnread: boolean;
  excluded: string[];
};

export type CalendarTask = {
  uid: string;
  summary: string;
  due: string | null;
  done: boolean;
};

export type ParsedCalendar = { events: CalendarEvent[]; tasks: CalendarTask[] };

type Property = { name: string; params: Record<string, string>; value: string };

const WARSAW = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Warsaw",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export const warsawWall = (at: Date) => WARSAW.format(at).replace(" ", "T");

const WEEKDAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function parseLine(line: string): Property | null {
  const colon = line.indexOf(":");
  if (colon < 1) return null;
  const [name, ...rawParams] = line.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const raw of rawParams) {
    const equals = raw.indexOf("=");
    if (equals > 0) params[raw.slice(0, equals).toUpperCase()] = raw.slice(equals + 1);
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1).trim() };
}

const unescapeText = (value: string) =>
  value.replace(/\\([nN,;\\])/g, (_, char: string) => (char === "n" || char === "N" ? " " : char)).trim();

// "20261013", "20261013T190000" or "20261013T190000Z". A time in UTC is moved
// to Warsaw; any other time is read as written.
function wallTime(value: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, utc] = match;
  if (hour === undefined) return `${year}-${month}-${day}`;
  if (!utc) return `${year}-${month}-${day}T${hour}:${minute}`;
  const at = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +second));
  return Number.isNaN(at.getTime()) ? null : warsawWall(at);
}

function repeatRule(value: string): RepeatRule | null {
  const parts = new Map(value.split(";").map((part) => part.split("=") as [string, string]));
  const frequency = parts.get("FREQ")?.toLowerCase() as Frequency | undefined;
  if (!frequency || !["daily", "weekly", "monthly", "yearly"].includes(frequency)) return null;
  const known = new Set(["FREQ", "INTERVAL", "UNTIL", "COUNT", "WKST", ...(frequency === "weekly" ? ["BYDAY"] : [])]);
  if ([...parts.keys()].some((key) => !known.has(key))) return null;
  const weekdays = (parts.get("BYDAY") ?? "").split(",").filter(Boolean).map((code) => WEEKDAY_CODES.indexOf(code));
  if (weekdays.includes(-1)) return null;
  const interval = Number(parts.get("INTERVAL") ?? 1);
  const count = parts.has("COUNT") ? Number(parts.get("COUNT")) : null;
  const until = parts.has("UNTIL") ? wallTime(parts.get("UNTIL") ?? "") : null;
  if (!Number.isInteger(interval) || interval < 1) return null;
  if (count !== null && (!Number.isInteger(count) || count < 1)) return null;
  if (parts.has("UNTIL") && !until) return null;
  // A date-only end covers that whole day.
  return { frequency, interval, count, weekdays, until: until && until.length === 10 ? `${until}T23:59` : until };
}

function unfold(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

type Draft = { kind: "VEVENT" | "VTODO"; props: Map<string, Property>; excluded: string[] };

function eventFrom(draft: Draft): (CalendarEvent & { override: string | null }) | null {
  const startProp = draft.props.get("DTSTART");
  const start = startProp ? wallTime(startProp.value) : null;
  if (!start || draft.props.get("STATUS")?.value === "CANCELLED") return null;
  const rule = draft.props.get("RRULE")?.value;
  const repeat = rule ? repeatRule(rule) : null;
  const override = draft.props.get("RECURRENCE-ID");
  return {
    uid: draft.props.get("UID")?.value ?? "",
    summary: unescapeText(draft.props.get("SUMMARY")?.value ?? ""),
    start,
    end: wallTime(draft.props.get("DTEND")?.value ?? ""),
    allDay: start.length === 10,
    location: unescapeText(draft.props.get("LOCATION")?.value ?? ""),
    repeat,
    repeatUnread: Boolean(rule) && !repeat,
    excluded: draft.excluded,
    override: override ? wallTime(override.value) : null,
  };
}

function taskFrom(draft: Draft): CalendarTask {
  const status = draft.props.get("STATUS")?.value;
  return {
    uid: draft.props.get("UID")?.value ?? "",
    summary: unescapeText(draft.props.get("SUMMARY")?.value ?? ""),
    due: wallTime(draft.props.get("DUE")?.value ?? "")?.slice(0, 10) ?? null,
    done: status === "COMPLETED" || status === "CANCELLED" || draft.props.has("COMPLETED"),
  };
}

export function parseCalendar(text: string): ParsedCalendar {
  const events: (CalendarEvent & { override: string | null })[] = [];
  const tasks: CalendarTask[] = [];
  let draft: Draft | null = null;
  // Alarms and time zone rules sit inside or next to entries and carry their
  // own DTSTART and RRULE lines, which are not the entry's.
  let nested = 0;
  for (const line of unfold(text)) {
    const prop = parseLine(line);
    if (!prop) continue;
    if (prop.name === "BEGIN") {
      if (draft) nested += 1;
      else if (prop.value === "VEVENT" || prop.value === "VTODO") draft = { kind: prop.value, props: new Map(), excluded: [] };
    } else if (prop.name === "END") {
      if (nested > 0) nested -= 1;
      else if (draft && prop.value === draft.kind) {
        if (draft.kind === "VTODO") tasks.push(taskFrom(draft));
        else {
          const event = eventFrom(draft);
          if (event) events.push(event);
        }
        draft = null;
      }
    } else if (draft && nested === 0) {
      if (prop.name === "EXDATE") {
        for (const value of prop.value.split(",")) {
          const wall = wallTime(value);
          if (wall) draft.excluded.push(wall);
        }
      } else if (!draft.props.has(prop.name)) draft.props.set(prop.name, prop);
    }
  }
  // A moved occurrence is its own entry; the series skips its old date.
  for (const moved of events) {
    if (!moved.override) continue;
    events.find((event) => event.uid === moved.uid && event.repeat)?.excluded.push(moved.override);
  }
  return {
    events: events.map(({ override, ...event }) => (override ? { ...event, repeat: null, repeatUnread: false } : event)),
    tasks: tasks.filter((task) => task.summary),
  };
}
