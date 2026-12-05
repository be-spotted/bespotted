import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { parseCalendar, warsawWall } = await import("../src/hub/ics.ts");
const { hubView, monthWeeks, occurrences, shiftMonth } = await import("../src/hub/hubModel.ts");
const { pageFromHash, hashForPage } = await import("../src/shell/pages.ts");

const calendar = (...entries) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...entries.flat(), "END:VCALENDAR", ""].join("\r\n");
const event = (uid, ...lines) => ["BEGIN:VEVENT", `UID:${uid}`, ...lines, "END:VEVENT"];
const task = (uid, ...lines) => ["BEGIN:VTODO", `UID:${uid}`, ...lines, "END:VTODO"];
// Sunday 29 November 2026, 12:00 in Warsaw.
const NOW = new Date("2026-11-29T11:00:00Z");

test("the hub has its own address", () => {
  assert.equal(pageFromHash("#hub"), "hub");
  assert.equal(hashForPage("hub"), "#hub");
});

test("times are read as Warsaw wall-clock text", () => {
  assert.equal(warsawWall(new Date("2026-07-01T10:30:00Z")), "2026-07-01T12:30");
  const { events } = parseCalendar(calendar(
    event("zone", "SUMMARY:Konsultacja", "DTSTART;TZID=Europe/Warsaw:20261127T110000", "DTEND;TZID=Europe/Warsaw:20261127T120000"),
    event("utc", "SUMMARY:Call", "DTSTART:20261201T180000Z"),
    event("day", "SUMMARY:Targi\\, hala C13", "DTSTART;VALUE=DATE:20261202", "DTEND;VALUE=DATE:20261203", "LOCATION:Wroc", " ław"),
    event("off", "SUMMARY:Odwołane", "DTSTART:20261201T180000Z", "STATUS:CANCELLED"),
  ));
  assert.deepEqual(events.map((item) => [item.uid, item.start, item.end, item.allDay]), [
    ["zone", "2026-11-27T11:00", "2026-11-27T12:00", false],
    ["utc", "2026-12-01T19:00", null, false],
    ["day", "2026-12-02", "2026-12-03", true],
  ]);
  assert.equal(events[2].summary, "Targi, hala C13");
  assert.equal(events[2].location, "Wrocław", "a folded line is joined");
});

test("time zone rules and alarms inside the file are not entries", () => {
  const { events } = parseCalendar(calendar(
    ["BEGIN:VTIMEZONE", "TZID:Europe/Warsaw", "BEGIN:STANDARD", "DTSTART:19961027T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD", "END:VTIMEZONE"],
    event("alarm", "SUMMARY:Dnd", "DTSTART;TZID=Europe/Warsaw:20261126T190000", "BEGIN:VALARM", "TRIGGER:-PT15M", "SUMMARY:Przypomnienie", "END:VALARM"),
  ));
  assert.equal(events.length, 1);
  assert.equal(events[0].summary, "Dnd");
  assert.equal(events[0].repeat, null);
});

test("a weekly rule repeats until its end and skips excluded and moved dates", () => {
  const { events } = parseCalendar(calendar(
    event("dnd", "SUMMARY:Dnd", "DTSTART;TZID=Europe/Warsaw:20261126T190000", "RRULE:FREQ=WEEKLY;UNTIL=20261224T225959Z", "EXDATE;TZID=Europe/Warsaw:20261210T190000"),
    event("dnd", "SUMMARY:Dnd w środę", "DTSTART;TZID=Europe/Warsaw:20261216T180000", "RECURRENCE-ID;TZID=Europe/Warsaw:20261217T190000"),
  ));
  assert.deepEqual(occurrences(events[0], "2026-11-29", "2027-01-31T23:59"), ["2026-12-03T19:00", "2026-12-24T19:00"]);
  assert.deepEqual(occurrences(events[1], "2026-11-29", "2027-01-31T23:59"), ["2026-12-16T18:00"]);
});

test("rules count, step and pick weekdays", () => {
  const rule = (start, value) => parseCalendar(calendar(event("r", "SUMMARY:x", start, `RRULE:${value}`))).events[0];
  assert.deepEqual(
    occurrences(rule("DTSTART;VALUE=DATE:20261130", "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=5"), "2026-11-01", "2027-03-01"),
    ["2026-11-30", "2026-12-02", "2026-12-14", "2026-12-16", "2026-12-28"],
  );
  assert.deepEqual(occurrences(rule("DTSTART;VALUE=DATE:20261129", "FREQ=DAILY;INTERVAL=3"), "2026-12-01", "2026-12-09"), ["2026-12-02", "2026-12-05", "2026-12-08"]);
  assert.deepEqual(occurrences(rule("DTSTART;VALUE=DATE:20261031", "FREQ=MONTHLY"), "2026-11-01", "2027-03-31"), ["2026-12-31", "2027-01-31", "2027-03-31"]);
  assert.deepEqual(occurrences(rule("DTSTART;VALUE=DATE:20250115", "FREQ=YEARLY"), "2026-01-01", "2027-12-31"), ["2026-01-15", "2027-01-15"]);
});

test("a rule the panel cannot read keeps the first date and is named", () => {
  const view = hubView(calendar(event("odd", "SUMMARY:Zarząd", "DTSTART;VALUE=DATE:20261201", "RRULE:FREQ=MONTHLY;BYDAY=1TU")), NOW);
  assert.deepEqual(view.unreadRepeats, ["Zarząd"]);
  assert.deepEqual(view.upcoming.map((day) => day.day), ["2026-12-01"]);
  assert.equal(view.upcoming[0].events[0].repeats, true);
});

test("the next events run from today for 60 days, by day and time", () => {
  const view = hubView(calendar(
    event("old", "SUMMARY:Wczoraj", "DTSTART;TZID=Europe/Warsaw:20261128T100000"),
    event("late", "SUMMARY:Wieczór", "DTSTART;TZID=Europe/Warsaw:20261129T200000", "DTEND;TZID=Europe/Warsaw:20261129T213000"),
    event("early", "SUMMARY:Rano", "DTSTART;TZID=Europe/Warsaw:20261129T080000"),
    event("trip", "SUMMARY:Wyjazd", "DTSTART;VALUE=DATE:20261127", "DTEND;VALUE=DATE:20261201"),
    event("edge", "SUMMARY:Ostatni dzień", "DTSTART;VALUE=DATE:20270128"),
    event("far", "SUMMARY:Za daleko", "DTSTART;VALUE=DATE:20270129"),
  ), NOW);
  assert.equal(view.today, "2026-11-29");
  assert.deepEqual(view.upcoming.map((day) => [day.day, day.events.map((item) => item.summary)]), [
    ["2026-11-29", ["Wyjazd", "Rano", "Wieczór"]],
    ["2026-11-30", ["Wyjazd"]],
    ["2027-01-28", ["Ostatni dzień"]],
  ]);
  const evening = view.upcoming[0].events[2];
  assert.deepEqual([evening.time, evening.endTime], ["20:00", "21:30"]);
  assert.equal(view.upcoming[0].events[0].time, null);
});

test("a month is whole weeks from Monday with each day's events", () => {
  const { events } = parseCalendar(calendar(
    event("w", "SUMMARY:Warsztaty", "DTSTART;TZID=Europe/Warsaw:20261203T153000"),
    event("trip", "SUMMARY:Wyjazd", "DTSTART;VALUE=DATE:20261130", "DTEND;VALUE=DATE:20261202"),
    event("dnd", "SUMMARY:Dnd", "DTSTART;TZID=Europe/Warsaw:20261126T190000", "RRULE:FREQ=WEEKLY"),
  ));
  const weeks = monthWeeks(events, "2026-12");
  assert.equal(weeks.length, 5);
  assert.deepEqual([weeks[0][0].day, weeks[0][0].inMonth, weeks[4][6].day, weeks[4][6].inMonth], ["2026-11-30", false, "2027-01-03", false]);
  const names = (day) => weeks.flat().find((cell) => cell.day === day).events.map((item) => item.summary);
  assert.deepEqual(names("2026-11-30"), ["Wyjazd"]);
  assert.deepEqual(names("2026-12-01"), ["Wyjazd"]);
  assert.deepEqual(names("2026-12-02"), []);
  assert.deepEqual(names("2026-12-03"), ["Warsztaty", "Dnd"]);
  assert.deepEqual(names("2026-12-31"), ["Dnd"]);
  assert.equal(monthWeeks(events, "2027-02").length, 4, "February 2027 starts on a Monday");
  assert.deepEqual([shiftMonth("2026-12", 1), shiftMonth("2026-01", -1)], ["2027-01", "2025-12"]);
});

test("open tasks come first by due date and done ones are only counted", () => {
  const view = hubView(calendar(
    task("a", "SUMMARY:bez terminu", "STATUS:NEEDS-ACTION"),
    task("b", "SUMMARY:po terminie", "STATUS:NEEDS-ACTION", "DUE;VALUE=DATE:20261115"),
    task("c", "SUMMARY:na dziś", "STATUS:NEEDS-ACTION", "DUE;VALUE=DATE:20261129"),
    task("d", "SUMMARY:zrobione", "STATUS:COMPLETED", "COMPLETED:20261116T003000Z"),
    task("e", "STATUS:NEEDS-ACTION"),
  ), NOW);
  assert.deepEqual(view.tasks.map((item) => [item.summary, item.due, item.overdue]), [
    ["po terminie", "2026-11-15", true],
    ["na dziś", "2026-11-29", false],
    ["bez terminu", null, false],
  ]);
  assert.deepEqual(view.doneTasks, ["zrobione"]);
});
