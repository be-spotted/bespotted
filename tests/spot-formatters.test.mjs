import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { createSpotFormatters } = await import("../src/features/map/spotFormatters.ts");

const NOW = Date.parse("2026-11-03T12:00:00.000Z");
const pl = createSpotFormatters("pl", () => NOW);
const en = createSpotFormatters("en", () => NOW);
const ago = (minutes) => new Date(NOW - minutes * 60000).toISOString();

test("feed timestamps use the app language", () => {
  assert.equal(pl.formatFeedTimestamp(ago(0)), "teraz");
  assert.equal(en.formatFeedTimestamp(ago(0)), "now");
  assert.equal(pl.formatFeedTimestamp(ago(5)), "5 min");
  assert.equal(pl.formatFeedTimestamp(ago(120)), "2 godz.");
  assert.equal(en.formatFeedTimestamp(ago(120)), "2 h");
  assert.equal(pl.formatFeedTimestamp("not a date"), "");
});

test("future timestamps never go negative", () => {
  assert.equal(en.formatFeedTimestamp(ago(-30)), "now");
});

test("distance labels use the app language", () => {
  assert.equal(pl.formatSpotDistance({ distanceKm: 0.25 }), "250 m od Ciebie");
  assert.equal(en.formatSpotDistance({ distanceKm: 0.25 }), "250 m away");
  assert.equal(en.formatSpotDistance({ distanceKm: 3.14 }), "3.1 km away");
  assert.equal(pl.formatSpotDistance({ distanceKm: Number.NaN }), "Dystans niedostępny");
  assert.equal(en.formatFeedDistance({ distanceKm: Number.POSITIVE_INFINITY }), "no distance");
  assert.equal(pl.formatFeedDistance({ distanceKm: 0.5 }), "500 m");
  assert.equal(pl.formatFeedDistance({ distanceKm: 7.94 }), "7,9 km");
  assert.equal(en.formatFeedDistance({ distanceKm: 7.94 }), "7.9 km");
});

test("meetup time falls back to the raw value, expiry to nothing", () => {
  assert.equal(en.formatMeetupTime("Saturday evening"), "Saturday evening");
  assert.equal(en.formatExpiresAt("Saturday evening"), "");
  assert.equal(en.formatMeetupTime(null), "");
});

test("visibility label follows the copy", () => {
  assert.equal(pl.visibilityLabelFor("followers").length > 0, true);
  assert.notEqual(pl.visibilityLabelFor("followers"), pl.visibilityLabelFor("public"));
});

test("feed timestamps switch units at the hour and day boundaries", () => {
  assert.equal(en.formatFeedTimestamp(ago(59)), "59 min");
  assert.equal(en.formatFeedTimestamp(ago(60)), "1 h");
  assert.equal(pl.formatFeedTimestamp(ago(1439)), "23 godz.");
  assert.equal(en.formatFeedTimestamp(ago(1500)), en.formatProfileSpotDate(ago(1500)));
});

test("invalid dates give empty labels", () => {
  assert.equal(en.formatProfileSpotDate("nope"), "");
  assert.equal(en.formatDetailTimestamp("nope"), "");
});

test("an older post's date reads day before month in both languages", () => {
  const value = new Date(2026, 10, 10, 22, 10).toISOString();
  const later = () => new Date(2026, 10, 15, 12, 0).getTime();
  assert.equal(createSpotFormatters("pl", later).formatFeedTimestamp(value), "10 lis");
  assert.equal(createSpotFormatters("en", later).formatFeedTimestamp(value), "10 Nov");
});

test("a meetup's date and time use a 24-hour clock in both languages", () => {
  const value = new Date(2026, 10, 20, 18, 30).toISOString();
  assert.equal(pl.formatMeetupTime(value), "20 lis, 18:30");
  assert.equal(en.formatMeetupTime(value), "20 Nov, 18:30");
  assert.equal(en.formatExpiresAt(value), "20 Nov, 18:30");
});

test("the detail timestamp is the one short form, with the year only from another year", () => {
  const value = new Date(2026, 10, 12, 20, 55).toISOString();
  assert.equal(pl.formatDetailTimestamp(value), "12 lis, 20:55");
  assert.equal(en.formatDetailTimestamp(value), "12 Nov, 20:55");
  const older = new Date(2025, 9, 19, 19, 42).toISOString();
  assert.equal(pl.formatDetailTimestamp(older), "19 paź 2025, 19:42");
  assert.equal(en.formatDetailTimestamp(older), "19 Oct 2025, 19:42");
  assert.equal(en.formatProfileSpotDate(value), "12 Nov");
});
