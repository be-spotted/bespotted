import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { isEventRunning, nextEventRunningChange } = await import("../src/features/spots/eventTime.ts");
const { spotPinFace } = await import("../src/features/map/spotPin.ts");
// By URL, so the app's type check does not follow it into the web app.
const { nextPinChangeAt } = await import(new URL("../src/features/map/usePinClock.ts", import.meta.url).href);

const HOUR = 3_600_000;
// Friday 2026-11-06, 12:00 local time.
const now = new Date(2026, 10, 6, 12, 0).getTime();
const iso = (time) => new Date(time).toISOString();
const meetup = (startsIn, fields = {}) => ({
  id: "m",
  authorName: "marta",
  createdAt: iso(now - 24 * HOUR),
  expiresAt: iso(now + startsIn + 6 * HOUR),
  isAnonymous: false,
  isMeetup: true,
  meetupAt: null,
  meetupStartsAt: iso(now + startsIn),
  repliesCount: 0,
  ...fields,
});
const post = { ...meetup(0), isMeetup: false, meetupStartsAt: null };

test("a meetup runs from its start until its post ends", () => {
  assert.equal(isEventRunning(meetup(60_000), now), false);
  assert.equal(isEventRunning(meetup(0), now), true);
  assert.equal(isEventRunning(meetup(-5 * HOUR), now), true);
  assert.equal(isEventRunning(meetup(-6 * HOUR), now), false);
  assert.equal(isEventRunning(meetup(-2 * HOUR, { expiresAt: iso(now - HOUR) }), now), false);
  assert.equal(isEventRunning(post, now), false);
  assert.equal(isEventRunning({ ...meetup(0), meetupStartsAt: null, meetupAt: "Sobota" }, now), false);
});

test("a market whose post stays up for weeks runs only for the first 6 hours", () => {
  const market = (startsIn) => meetup(startsIn, { expiresAt: iso(now + 30 * 24 * HOUR) });
  assert.equal(isEventRunning(market(-5 * HOUR), now), true);
  assert.equal(isEventRunning(market(-7 * HOUR), now), false);
  assert.equal(isEventRunning(meetup(-2 * HOUR, { expiresAt: null }), now), true);
  assert.equal(isEventRunning(meetup(-7 * HOUR, { expiresAt: null }), now), false);
});

test("the next change is the start, then the end, then nothing", () => {
  assert.equal(nextEventRunningChange(meetup(2 * HOUR), now), now + 2 * HOUR);
  assert.equal(nextEventRunningChange(meetup(-2 * HOUR), now), now + 4 * HOUR);
  assert.equal(nextEventRunningChange(meetup(-2 * HOUR, { expiresAt: iso(now + HOUR) }), now), now + HOUR);
  assert.equal(nextEventRunningChange(meetup(-7 * HOUR), now), null);
  assert.equal(nextEventRunningChange(post, now), null);
});

test("a running meetup's pin reads teraz or now in place of its hour", () => {
  assert.deepEqual(spotPinFace(meetup(-HOUR), now, "pl"), { kind: "time", label: "teraz" });
  assert.deepEqual(spotPinFace(meetup(-HOUR), now, "en"), { kind: "time", label: "now" });
  assert.deepEqual(spotPinFace(meetup(HOUR), now, "pl"), { kind: "time", label: "13:00" });
  // Over, but shown again (the author's own): its hour, as before.
  assert.deepEqual(spotPinFace(meetup(-7 * HOUR), now, "pl"), { kind: "time", label: "05:00" });
});

test("a meetup that started before midnight still reads teraz after it", () => {
  const night = new Date(2026, 10, 7, 0, 30).getTime();
  const started = { ...meetup(0), meetupStartsAt: iso(new Date(2026, 10, 6, 23, 0).getTime()), expiresAt: iso(new Date(2026, 10, 7, 5, 0).getTime()) };
  assert.deepEqual(spotPinFace(started, night, "pl"), { kind: "time", label: "teraz" });
});

test("without a language the pin keeps the hour", () => {
  assert.deepEqual(spotPinFace(meetup(-HOUR), now), { kind: "time", label: "11:00" });
});

test("the pin clock waits for the nearest change among the posts", () => {
  assert.equal(nextPinChangeAt([post, meetup(3 * HOUR), meetup(-5 * HOUR)], now), now + HOUR);
  assert.equal(nextPinChangeAt([post], now), null);
  assert.equal(nextPinChangeAt([], now), null);
});

test("the map draws its pins again when the pin clock moves", () => {
  const layout = readFileSync(new URL("../webapp/src/features/map/useMapLayout.ts", import.meta.url), "utf8");
  assert.match(layout, /const clock = usePinClock\(spots\);/);
  assert.match(layout, /before\?\.clock === clock &&/);
  assert.match(layout, /\}, \[clock, levels\]\);/);
});
