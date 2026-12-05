import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

// The picker works in the browser's own zone: pin one with daylight saving time.
process.env.TZ = "Europe/Warsaw";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  addLocalDays,
  ceilToStep,
  floorToStep,
  HOUR_MS,
  isDayInRange,
  monthIndex,
  monthWeeks,
  pickDay,
  startOfLocalDay,
  stepClockField,
  steppedRange,
  withLocalDay,
  withLocalTime,
} = await import("../src/lib/dateTimeMath.ts");
const { activeUntilProblem, activeUntilRange, endAfterStartMove, endForHours, ttlHoursUntil } =
  await import("../src/features/spots/activeUntil.ts");
const { COMPOSER_TIME_COPY, durationLabel, PICKER_LABELS, pickerLocale } = await import(
  "../src/i18n/composerTimeCopy.ts"
);
const { publishQuickChoices } = await import("../src/features/spots/publishQuickChoices.ts");
const { MAX_SCHEDULE_AHEAD_MS, MIN_SCHEDULE_AHEAD_MS } = await import(
  "../src/features/spots/schedule.ts"
);

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const local = (...parts) => new Date(...parts).getTime();
const MINUTE = 60_000;
const DAY = 24 * HOUR_MS;

test("only days with an allowed moment can be picked", () => {
  // 15 Nov 14:37: the earliest offered time is 14:40, the latest 23:55 a day later.
  const range = steppedRange({ min: local(2026, 10, 15, 14, 37, 20), max: local(2026, 10, 16, 23, 58) }, 5);
  assert.equal(range.min, local(2026, 10, 15, 14, 40));
  assert.equal(range.max, local(2026, 10, 16, 23, 55));
  assert.equal(isDayInRange(new Date(2026, 10, 14), range), false);
  assert.equal(isDayInRange(new Date(2026, 10, 15), range), true);
  assert.equal(isDayInRange(new Date(2026, 10, 16), range), true);
  assert.equal(isDayInRange(new Date(2026, 10, 17), range), false);
  // A time on the grid stays where it is.
  assert.equal(ceilToStep(local(2026, 10, 15, 14, 40), 5), local(2026, 10, 15, 14, 40));
  assert.equal(floorToStep(local(2026, 10, 15, 14, 44, 59), 5), local(2026, 10, 15, 14, 40));
  // Picking a day keeps the hour and pulls it into the range when it falls out.
  const nineAm = local(2026, 10, 16, 9, 0);
  assert.equal(pickDay(nineAm, new Date(2026, 10, 15), range), range.min);
  assert.equal(pickDay(local(2026, 10, 15, 20, 0), new Date(2026, 10, 16), range), local(2026, 10, 16, 20, 0));
});

test("a month grid starts on Monday in both languages and crosses month edges", () => {
  assert.deepEqual(pickerLocale("pl"), { locale: "pl-PL", weekStart: 1 });
  assert.deepEqual(pickerLocale("en"), { locale: "en-GB", weekStart: 1 });

  const november = monthIndex(new Date(2026, 10, 1));
  const monday = monthWeeks(november, 1);
  // 1 Nov 2026 is a Sunday: on a Monday grid the first row starts on 26 Oct.
  assert.equal(monday[0][0].getTime(), local(2026, 9, 26));
  assert.equal(monday[0][6].getTime(), local(2026, 10, 1));
  assert.equal(monday.at(-1).at(-1).getTime(), local(2026, 11, 6));
  for (const week of monday) assert.equal(week[0].getDay(), 1);
  const sunday = monthWeeks(november, 0);
  assert.equal(sunday[0][0].getTime(), local(2026, 10, 1));
  assert.equal(sunday.length, 6);
  // December to January steps the year.
  assert.equal(monthIndex(new Date(2026, 11, 31)) + 1, monthIndex(new Date(2027, 0, 1)));
  assert.equal(addLocalDays(new Date(2026, 11, 31), 1).getTime(), local(2027, 0, 1));
});

test("every month has six week rows, so the calendar never changes height", () => {
  // February 2027 starts on a Monday and fills exactly four weeks.
  const february = monthWeeks(monthIndex(new Date(2027, 1, 1)), 1);
  assert.equal(february.length, 6);
  assert.equal(february[0][0].getTime(), local(2027, 1, 1));
  for (let month = 0; month < 24; month += 1) {
    const index = monthIndex(new Date(2026, month, 1));
    for (const weekStart of [0, 1]) assert.equal(monthWeeks(index, weekStart).length, 6);
  }
});

test("days and hours stay on the wall clock across a daylight saving change", () => {
  // 25 Oct 2026 has 25 hours in Warsaw, 28 Mar 2027 has 23.
  const autumn = new Date(2026, 9, 25);
  assert.equal(addLocalDays(autumn, 1).getTime() - autumn.getTime(), 25 * HOUR_MS);
  assert.equal(addLocalDays(autumn, 1).getHours(), 0);
  assert.equal(startOfLocalDay(local(2026, 9, 25, 23, 30)).getTime(), autumn.getTime());
  const spring = new Date(2027, 2, 28);
  assert.equal(addLocalDays(spring, 1).getTime() - spring.getTime(), 23 * HOUR_MS);

  const morning = local(2027, 2, 27, 8, 0);
  assert.equal(new Date(withLocalDay(morning, spring)).getHours(), 8);
  assert.equal(withLocalDay(morning, new Date(2027, 6, 1)), Date.parse("2027-07-01T06:00:00Z"));
  // 02:30 does not exist on 28 March: it lands after the jump.
  assert.equal(withLocalTime(spring.getTime(), 2, 30), Date.parse("2027-03-28T01:30:00Z"));
  assert.equal(withLocalTime(spring.getTime(), 18, 35), Date.parse("2027-03-28T16:35:00Z"));
  // A whole week on such a day still counts 23 hours for that day.
  const range = { min: spring.getTime(), max: addLocalDays(spring, 7).getTime() };
  assert.equal(isDayInRange(spring, range), true);
  assert.equal(isDayInRange(addLocalDays(spring, 7), range), true);
});

test("the hour and minute fields step on the grid and wrap like a clock", () => {
  assert.equal(stepClockField(23, 1, 24), 0);
  assert.equal(stepClockField(0, -1, 24), 23);
  assert.equal(stepClockField(23, 1, 60, 5), 25);
  assert.equal(stepClockField(23, -1, 60, 5), 20);
  assert.equal(stepClockField(25, -1, 60, 5), 20);
  assert.equal(stepClockField(55, 1, 60, 5), 0);
  assert.equal(stepClockField(0, -1, 60, 5), 55);
});

test("active until turns into the whole hours the server takes", () => {
  const start = local(2026, 10, 15, 14, 37);
  const range = activeUntilRange(start);
  assert.equal(range.min, start + HOUR_MS);
  assert.equal(range.max, start + 744 * HOUR_MS);
  // The nearest hour, 1 to 744 like the server's clamp.
  assert.equal(ttlHoursUntil(start, local(2026, 10, 18, 20, 0)), 77);
  assert.equal(ttlHoursUntil(start, start + 3 * HOUR_MS + 29 * MINUTE), 3);
  assert.equal(ttlHoursUntil(start, start + 3 * HOUR_MS + 31 * MINUTE), 4);
  assert.equal(ttlHoursUntil(start, start), 1);
  assert.equal(ttlHoursUntil(start, start + 40 * DAY), 744);
  assert.equal(activeUntilProblem(start, start + 20 * MINUTE), "too_soon");
  assert.equal(activeUntilProblem(start, start + 55 * MINUTE), "too_soon");
  assert.equal(activeUntilProblem(start, start + HOUR_MS), null);
  assert.equal(activeUntilProblem(start, start + 744 * HOUR_MS), null);
  assert.equal(activeUntilProblem(start, start + 745 * HOUR_MS), "too_far");
  assert.equal(activeUntilProblem(start, Number.NaN), "too_soon");
  // Opening custom offers the same lifetime on the minute grid.
  const end = endForHours(start, 72, 5);
  assert.equal(end, local(2026, 10, 18, 14, 40));
  assert.equal(ttlHoursUntil(start, end), 72);
  const month = endForHours(start, 744, 5);
  assert.equal(activeUntilProblem(start, month), null);
  assert.equal(ttlHoursUntil(start, month), 744);
});

test("a new publish time keeps the end, or moves it to keep the lifetime", () => {
  const now = local(2026, 10, 15, 14, 0);
  const end = local(2026, 10, 18, 14, 0);
  // Still fits: the end stays and the lifetime shrinks.
  const later = local(2026, 10, 16, 14, 0);
  assert.equal(endAfterStartMove(now, later, end), end);
  assert.equal(ttlHoursUntil(later, end), 48);
  // Past the end: it moves along with the same 72 hours.
  const afterEnd = local(2026, 10, 20, 9, 0);
  const moved = endAfterStartMove(now, afterEnd, end);
  assert.equal(moved, afterEnd + 72 * HOUR_MS);
  assert.equal(activeUntilProblem(afterEnd, moved), null);
  // Too close: less than an hour after the new start.
  const close = end - 30 * MINUTE;
  assert.equal(endAfterStartMove(now, close, end), close + 72 * HOUR_MS);
  // Back to now when the plan is switched off, a month away from the end.
  const farStart = local(2026, 11, 12, 10, 0);
  const farEnd = farStart + 5 * DAY;
  assert.equal(endAfterStartMove(farStart, now, farEnd), now + 120 * HOUR_MS);
});

test("quick publish times are ahead and in range", () => {
  const afternoon = local(2026, 10, 15, 14, 37);
  const choices = publishQuickChoices(afternoon, local(2026, 10, 15, 16, 0));
  assert.equal(choices.tonight, local(2026, 10, 15, 18, 0));
  assert.equal(choices.tomorrowMorning, local(2026, 10, 16, 9, 0));
  assert.equal(choices.nextWeek, local(2026, 10, 22, 16, 0));
  for (const time of Object.values(choices)) {
    assert.ok(time - afternoon >= MIN_SCHEDULE_AHEAD_MS);
    assert.ok(time - afternoon <= MAX_SCHEDULE_AHEAD_MS);
  }
  // Tonight is gone once 18:00 is too close.
  assert.equal(publishQuickChoices(local(2026, 10, 15, 17, 59), afternoon).tonight, null);
  assert.equal(publishQuickChoices(local(2026, 10, 15, 19, 0), afternoon).tonight, null);
});

test("lifetimes read the same in both languages and the copy has no dashes", () => {
  assert.equal(durationLabel(72, "pl"), "3 dni");
  assert.equal(durationLabel(24, "pl"), "1 dzień");
  assert.equal(durationLabel(29, "pl"), "1 dzień 5 godz.");
  assert.equal(durationLabel(5, "pl"), "5 godz.");
  assert.equal(durationLabel(72, "en"), "3 days");
  assert.equal(durationLabel(25, "en"), "1 day 1 h");
  assert.equal(durationLabel(744, "en"), "31 days");
  for (const copy of [COMPOSER_TIME_COPY, PICKER_LABELS]) {
    assert.deepEqual(Object.keys(copy.pl).sort(), Object.keys(copy.en).sort());
  }
  assert.doesNotMatch(JSON.stringify([COMPOSER_TIME_COPY, PICKER_LABELS]), /[–—]/);
});

test("every composer time uses the shared picker, never the browser's", () => {
  const panels = source("webapp/src/features/spots/ComposerOptionPanels.tsx");
  assert.match(panels, /<DateTimePanel/);
  assert.doesNotMatch(panels, /datetime-local|type="date"|type="time"/);
  const grid = source("webapp/src/ui/dateTimePicker/CalendarGrid.tsx");
  assert.match(grid, /role="grid"/);
  assert.match(grid, /aria-current=/);
});

test("typed clock digits set the value the same way on the web and in the app", async () => {
  const { typedClockValue } = await import("../src/lib/dateTimeMath.ts");
  // "1" may grow into 10 to 19, so it waits; "10" then sets 10.
  assert.equal(typedClockValue("hour", "1"), null);
  assert.equal(typedClockValue("hour", "10"), 10);
  assert.equal(typedClockValue("hour", "2"), null);
  assert.equal(typedClockValue("hour", "23"), 23);
  assert.equal(typedClockValue("hour", "24"), null);
  // A first digit that cannot start a two digit value is complete at once.
  assert.equal(typedClockValue("hour", "3"), 3);
  assert.equal(typedClockValue("minute", "5"), null);
  assert.equal(typedClockValue("minute", "7"), 7);
  assert.equal(typedClockValue("minute", "59"), 59);
  assert.equal(typedClockValue("minute", "60"), null);
  assert.equal(typedClockValue("minute", ""), null);
  for (const path of ["webapp/src/ui/dateTimePicker/TimeInput.tsx", "src/ui/dateTimePicker/TimeInput.tsx"]) {
    assert.match(source(path), /typedClockValue\(field, digits\)/);
  }
});

test("the app's picker is the web's: a calendar and a typed clock, no system dialog", () => {
  const field = source("src/features/spots/ComposerOptionPanels.tsx");
  const panel = source("src/ui/dateTimePicker/DateTimePanel.tsx");
  assert.match(field, /<DateTimePanel/);
  assert.match(field, /range=\{steppedRange\(picker\.range, MINUTE_STEP\)\}/);
  assert.match(panel, /<CalendarGrid/);
  assert.match(panel, /<TimeInput/);
  assert.match(panel, /pickDay\(value, day, range\)/);
  // An hour or minute that does not exist is said under the clock (web PR 707).
  assert.match(panel, /onProblem=\{setTimeProblem\}/);
  assert.match(panel, /labels\.badHour : labels\.badMinute/);
  for (const text of [field, panel]) assert.doesNotMatch(text, /datetimepicker|DateTimePickerAndroid/);
  const grid = source("src/ui/dateTimePicker/CalendarGrid.tsx");
  // Six fixed week rows, as on the web: no past weeks are cut off.
  assert.match(grid, /const weeks = monthWeeks\(month, weekStart\);/);
  assert.match(grid, /isDayInRange\(day, range\)/);
  assert.match(grid, /spansMonths \?/);
  // Rows of 40, as the web's (PR 756).
  assert.match(grid, /const CELL_HEIGHT = 40;/);
  const clock = source("src/ui/dateTimePicker/TimeInput.tsx");
  assert.match(clock, /keyboardType="number-pad"/);
  assert.match(clock, /stepClockField\(/);
  assert.match(clock, /accessibilityRole="adjustable"/);
});
