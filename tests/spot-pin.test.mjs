import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  hubCountLabel,
  hubCountLine,
  hubMeetupsLine,
  hubSpotsInOrder,
  postCountLabel,
  spotCardWhen,
  spotPinBadge,
  spotPinFace,
  spotPinLife,
  spotPinLook,
} = await import("../src/features/map/spotPin.ts");

const now = new Date(2026, 10, 6, 12, 0).getTime();
const at = (day, hour, minute = 0) => new Date(2026, 10, day, hour, minute).toISOString();
const spot = (fields = {}) => ({
  id: "a",
  authorName: "marta",
  createdAt: at(6, 6),
  expiresAt: at(6, 18),
  isAnonymous: false,
  isMeetup: false,
  meetupAt: null,
  repliesCount: 0,
  ...fields,
});

test("a post shows its author's initial, in capitals", () => {
  assert.deepEqual(spotPinFace(spot(), now), { kind: "initial", label: "M" });
  assert.deepEqual(spotPinFace(spot({ authorName: "  łukasz" }), now), { kind: "initial", label: "Ł" });
});

test("an anonymous post never shows anything from its author's name", () => {
  assert.deepEqual(spotPinFace(spot({ isAnonymous: true }), now), { kind: "anonymous" });
});

test("a meetup shows its time, even when it is anonymous", () => {
  const meetup = { isMeetup: true, meetupAt: at(6, 18, 5) };
  assert.deepEqual(spotPinFace(spot(meetup), now), { kind: "time", label: "18:05" });
  assert.deepEqual(spotPinFace(spot({ ...meetup, isAnonymous: true }), now), { kind: "time", label: "18:05" });
});

test("a meetup on another day shows its date, so its hour never reads as today's", () => {
  assert.deepEqual(spotPinFace(spot({ isMeetup: true, meetupAt: at(7, 22) }), now), { kind: "time", label: "07.11" });
  assert.deepEqual(spotPinFace(spot({ isMeetup: true, meetupAt: at(26, 22) }), now), { kind: "time", label: "26.11" });
  assert.deepEqual(spotPinFace(spot({ isMeetup: true, meetupAt: at(5, 22) }), now), { kind: "time", label: "05.11" });
});

test("a meetup with no usable time falls back to its author", () => {
  assert.deepEqual(spotPinFace(spot({ isMeetup: true, meetupAt: "soon" }), now), { kind: "initial", label: "M" });
  assert.deepEqual(spotPinFace(spot({ isMeetup: true, isAnonymous: true }), now), { kind: "anonymous" });
});

test("the ring shows the share of time left, in steps", () => {
  assert.equal(spotPinLife(spot(), now), 50);
  assert.equal(spotPinLife(spot(), now + 1000), 50);
  assert.equal(spotPinLife(spot({ expiresAt: at(6, 13) }), new Date(2026, 10, 7).getTime()), 0);
});

test("a post with no usable end date keeps a full ring", () => {
  assert.equal(spotPinLife(spot({ expiresAt: null }), now), 100);
  assert.equal(spotPinLife(spot({ expiresAt: "bad" }), now), 100);
  assert.equal(spotPinLife(spot({ expiresAt: at(6, 6) }), now), 100);
});

test("the reply badge is hidden at zero and capped above nine", () => {
  assert.equal(spotPinBadge(0), null);
  assert.equal(spotPinBadge(undefined), null);
  assert.equal(spotPinBadge(9), "9");
  assert.equal(spotPinBadge(10), "9+");
});

test("amber is only for meetups", () => {
  assert.equal(spotPinLook(spot(), now).kind, "post");
  assert.equal(spotPinLook(spot({ mine: true }), now).kind, "post");
  assert.equal(spotPinLook(spot({ isMeetup: true, meetupAt: at(6, 18) }), now).kind, "meetup");
});

test("a post card adds only what its pin does not show", () => {
  const options = { now, onHub: false };
  assert.equal(spotCardWhen(spot(), "pl", options), null);
  assert.equal(spotCardWhen(spot({ isMeetup: true, meetupAt: at(6, 18) }), "pl", options), null);
  assert.equal(spotCardWhen(spot({ isMeetup: true, meetupAt: at(7, 18) }), "pl", options), "18:00");
});

test("a hub card carries the hour, because its square shows none", () => {
  const options = { now, onHub: true };
  assert.equal(spotCardWhen(spot({ isMeetup: true, meetupAt: at(6, 18) }), "pl", options), "18:00");
  assert.equal(spotCardWhen(spot({ isMeetup: true, meetupAt: at(7, 18) }), "pl", options), "jutro 18:00");
  assert.equal(spotCardWhen(spot(), "pl", options), null);
});

test("a hub's count line uses Polish plurals and counts only today's meetups", () => {
  const meetup = (day) => spot({ isMeetup: true, meetupAt: at(day, 18) });
  assert.equal(hubCountLine([spot(), spot()], "pl", now), "2 wpisy");
  assert.equal(hubCountLine([spot(), meetup(6), meetup(7)], "pl", now), "3 wpisy · 1 wydarzenie dziś");
  assert.equal(
    hubCountLine([spot(), spot(), spot(), spot(), meetup(6), meetup(6)], "pl", now),
    "6 wpisów · 2 wydarzenia dziś",
  );
  assert.equal(hubCountLine([meetup(6)], "en", now), "1 post · 1 event today");
  assert.equal(hubMeetupsLine([spot(), spot()], "pl", now), null);
  assert.equal(hubMeetupsLine([spot(), meetup(6), meetup(7)], "pl", now), "1 wydarzenie dziś");
  assert.equal(hubMeetupsLine([meetup(6), meetup(6)], "en", now), "2 events today");
});

test("a hub lists coming meetups first, then the newest posts", () => {
  const older = spot({ id: "older", createdAt: at(6, 6) });
  const newer = spot({ id: "newer", createdAt: at(6, 9) });
  const past = spot({ id: "past", isMeetup: true, meetupAt: at(6, 9), createdAt: at(5, 9) });
  const later = spot({ id: "later", isMeetup: true, meetupAt: at(6, 20), createdAt: at(5, 9) });
  const soon = spot({ id: "soon", isMeetup: true, meetupAt: at(6, 14), createdAt: at(5, 9) });
  const ids = (spots) => hubSpotsInOrder(spots, now).map((item) => item.id);
  assert.deepEqual(ids([older, newer, past]), ["newer", "older", "past"]);
  assert.deepEqual(ids([older, later, soon, past]), ["soon", "later", "older", "past"]);
  assert.deepEqual(ids([]), []);
});

test("counts stay short enough for the square", () => {
  assert.equal(hubCountLabel(99), "99");
  assert.equal(hubCountLabel(112), "112");
  assert.equal(hubCountLabel(1000), "999+");
  assert.equal(postCountLabel(22, "pl"), "22 wpisy");
  assert.equal(postCountLabel(12, "pl"), "12 wpisów");
});
