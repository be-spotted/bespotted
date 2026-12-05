import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { dateFormat, formatDate, formatRelativeAge, formatWeekdayDateTime, localeFor } = await import("../src/lib/dateFormat.ts");
const { formatPublishAt } = await import("../src/features/spots/schedule.ts");
const { formatEventStart } = await import("../src/features/spots/eventTime.ts");

const PL = localeFor("pl");
const EN = localeFor("en");
// Friday 20 Nov 2026, 18:30 local time, so the test does not depend on the time zone.
const evening = new Date(2026, 10, 20, 18, 30).getTime();
const labels = { pl: { now: "teraz", hoursSuffix: " godz." }, en: { now: "now", hoursSuffix: "h" } };

test("Polish reads pl-PL, English reads en-GB", () => {
  assert.equal(PL, "pl-PL");
  assert.equal(EN, "en-GB");
});

test("the relative age counts minutes and hours, then shows the date", () => {
  const ago = (minutes) => evening - minutes * 60_000;
  assert.equal(formatRelativeAge(ago(0), evening, PL, labels.pl), "teraz");
  assert.equal(formatRelativeAge(ago(0), evening, EN, labels.en), "now");
  assert.equal(formatRelativeAge(ago(-5), evening, EN, labels.en), "now");
  assert.equal(formatRelativeAge(ago(5), evening, PL, labels.pl), "5 min");
  assert.equal(formatRelativeAge(ago(180), evening, PL, labels.pl), "3 godz.");
  assert.equal(formatRelativeAge(ago(180), evening, EN, labels.en), "3h");
  assert.equal(formatRelativeAge(ago(3 * 24 * 60), evening, PL, labels.pl), "17 lis");
  assert.equal(formatRelativeAge(ago(3 * 24 * 60), evening, EN, labels.en), "17 Nov");
  assert.equal(formatRelativeAge(Number.NaN, evening, EN, labels.en), "");
});

test("a calendar date is day then short month in both languages", () => {
  assert.equal(formatDate(evening, PL, "date"), "20 lis");
  assert.equal(formatDate(evening, EN, "date"), "20 Nov");
  assert.equal(formatDate(evening, PL, "dateYear"), "20 lis 2026");
  assert.equal(formatDate(evening, EN, "dateYear"), "20 Nov 2026");
});

test("a date with time uses a 24-hour clock in English too", () => {
  assert.equal(formatDate(evening, PL, "time"), "18:30");
  assert.equal(formatDate(evening, EN, "time"), "18:30");
  assert.equal(formatDate(new Date(2026, 10, 20, 9, 5), EN, "time"), "09:05");
  assert.equal(formatDate(evening, PL, "dateTime"), "20 lis, 18:30");
  assert.equal(formatDate(evening, EN, "dateTime"), "20 Nov, 18:30");
  assert.equal(formatDate(evening, PL, "dateTimeYear"), "20 lis 2026, 18:30");
  assert.equal(formatDate(evening, EN, "dateTimeYear"), "20 Nov 2026, 18:30");
  // One comma in Polish too: pl-PL alone would write "pt., 20 lis, 18:30".
  assert.equal(formatWeekdayDateTime(evening, PL), "pt. 20 lis, 18:30");
  assert.equal(formatWeekdayDateTime(evening, EN), "Fri 20 Nov, 18:30");
  assert.equal(formatWeekdayDateTime(new Date(2026, 11, 21, 7, 5), EN), "Mon 21 Dec, 07:05");
  assert.equal(formatWeekdayDateTime("nope", EN), "");
  assert.doesNotMatch(formatDate(evening, EN, "dateTimeYear"), /AM|PM/);
});

test("the picker gets its month and weekday names", () => {
  assert.equal(formatDate(evening, PL, "monthYear"), "listopad 2026");
  assert.equal(formatDate(evening, EN, "monthYear"), "November 2026");
  assert.equal(formatDate(evening, PL, "weekdayDayMonth"), "piątek, 20 listopada");
  assert.equal(formatDate(evening, EN, "weekdayDayMonth"), "Friday 20 November");
  assert.equal(formatDate(evening, PL, "weekdayLong"), "piątek");
  assert.equal(formatDate(evening, EN, "weekdayNarrow"), "F");
});

test("a value that is not a date gives an empty string", () => {
  assert.equal(formatDate("nope", EN, "dateTime"), "");
  assert.equal(formatDate(Number.NaN, PL, "date"), "");
});

test("a publish time and a later event start read the same way", () => {
  const iso = new Date(evening).toISOString();
  assert.equal(formatPublishAt(iso, "pl"), "pt. 20 lis, 18:30");
  assert.equal(formatPublishAt(iso, "en"), "Fri 20 Nov, 18:30");
  const monday = new Date(2026, 10, 16, 12, 0).getTime();
  assert.equal(formatEventStart(evening, "en", monday), formatPublishAt(iso, "en"));
});

test("each locale and kind builds its formatter once", () => {
  assert.equal(dateFormat(EN, "dateTime"), dateFormat(EN, "dateTime"));
  assert.notEqual(dateFormat(EN, "dateTime"), dateFormat(PL, "dateTime"));
  assert.notEqual(dateFormat(EN, "dateTime"), dateFormat(EN, "date"));
});
