import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { postGoneLabel, timeLeftLabel } = await import("../src/features/spots/timeLeft.ts");

const now = Date.parse("2026-11-10T12:00:00Z");
const at = (ms) => new Date(now + ms).toISOString();
const HOUR = 3_600_000;

test("a phone card shows how long a post has left, not a date", () => {
  assert.equal(timeLeftLabel(at(2 * 24 * HOUR + HOUR), "pl", now), "Jeszcze 2 dni");
  assert.equal(timeLeftLabel(at(2 * 24 * HOUR + HOUR), "en", now), "2 days left");
  assert.equal(timeLeftLabel(at(30 * HOUR), "pl", now), "Jeszcze 1 dzień");
  assert.equal(timeLeftLabel(at(30 * HOUR), "en", now), "1 day left");
  assert.equal(timeLeftLabel(at(5.5 * HOUR), "pl", now), "Jeszcze 5 godz.");
  assert.equal(timeLeftLabel(at(5.5 * HOUR), "en", now), "5 h left");
  assert.equal(timeLeftLabel(at(HOUR / 2), "pl", now), "Mniej niż godzina");
});

test("a feed row says the post itself goes away, so it never reads as an event's time", () => {
  assert.equal(postGoneLabel(at(2 * 24 * HOUR + HOUR), "pl", now), "Wpis zniknie za 2 dni");
  assert.equal(postGoneLabel(at(2 * 24 * HOUR + HOUR), "en", now), "Post expires in 2 days");
  assert.equal(postGoneLabel(at(30 * HOUR), "pl", now), "Wpis zniknie za 1 dzień");
  assert.equal(postGoneLabel(at(30 * HOUR), "en", now), "Post expires in 1 day");
  assert.equal(postGoneLabel(at(5.5 * HOUR), "pl", now), "Wpis zniknie za 5 godz.");
  assert.equal(postGoneLabel(at(5.5 * HOUR), "en", now), "Post expires in 5 h");
  assert.equal(postGoneLabel(at(HOUR / 2), "pl", now), "Wpis zniknie w ciągu godziny");
  assert.equal(postGoneLabel(at(HOUR / 2), "en", now), "Post expires within an hour");
  assert.equal(postGoneLabel(at(3 * 24 * HOUR), "pl", now), null);
  assert.equal(postGoneLabel(at(-HOUR), "en", now), null);
});

test("a post with three days or more left has no label", () => {
  assert.equal(timeLeftLabel(at(3 * 24 * HOUR), "pl", now), null);
  assert.equal(timeLeftLabel(at(11 * 24 * HOUR), "en", now), null);
});

test("an expired or unreadable date has no label", () => {
  assert.equal(timeLeftLabel(at(-HOUR), "pl", now), null);
  assert.equal(timeLeftLabel("not a date", "en", now), null);
});
