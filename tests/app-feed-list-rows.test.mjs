import assert from "node:assert/strict";
import { register } from "node:module";
import test, { mock } from "node:test";

register("./support/location-hook/loader.mjs", import.meta.url);

const { cellKey, changeRows } = await import("../src/features/map/feed/feedRows.ts");
const { createRoot } = await import("./support/location-hook/react.mjs");
const { useCalmFeed } = await import("../src/features/map/feed/useCalmFeed.ts");
const { LEAVE_DEADLINE_MS, useFeedListRows } = await import("../src/features/map/feed/useFeedListRows.ts");

const ids = (list) => list.map((item) => item.id);
const phases = (state) => state.rows.map((row) => `${row.id}:${row.phase}`);
const known = new Map();
const items = (...names) => names.map((id) => known.get(id) ?? known.set(id, { id }).get(id));
const change = (previous, list, { key = "feed", fades = () => true, animate = true, now = 0 } = {}) =>
  changeRows(previous, { key, items: list, fades, animate, now });

test("rows that left fade out only where the reader sees them", () => {
  const first = change(null, items("a", "b", "c"));
  assert.deepEqual(first.entering.size, 0);
  const next = change(first, items("a", "d"), { fades: (item) => item.id === "b" });
  // b is in view: it stays to fade; c is out of view and goes at once.
  assert.deepEqual(phases(next), ["a:shown", "b:leaving", "d:shown"]);
  assert.deepEqual([...next.entering], ["d"]);
  // A row that stays keeps its object, so its cell does not render again.
  assert.equal(next.rows[0], first.rows[0]);
});

test("no motion, or another feed, changes the rows at once", () => {
  const first = change(null, items("a", "b"));
  const still = change(first, items("b", "c"), { animate: false });
  assert.deepEqual(phases(still), ["b:shown", "c:shown"]);
  assert.equal(still.entering.size, 0);
  const other = change(first, items("x"), { key: "other" });
  assert.deepEqual(phases(other), ["x:shown"]);
  assert.equal(other.entering.size, 0);
});

test("the same list keeps the rows and their entering set", () => {
  const first = change(null, items("a"));
  const next = change(first, items("a", "b"), { now: 5 });
  const same = change(next, items("a", "b"), { now: 9 });
  assert.equal(same.rows, next.rows);
  assert.equal(same.entering, next.entering);
  assert.equal(same.changedAt, 5);
});

test("another feed gives a post it shares with the last one a new cell key", () => {
  const first = change(null, items("a", "b"));
  const same = change(first, items("b", "c"));
  assert.equal(same.scope, first.scope);
  const other = change(same, items("x", "b"), { key: "other" });
  assert.notEqual(cellKey(other.scope, "b"), cellKey(same.scope, "b"));
  const back = change(other, items("a", "b"));
  assert.notEqual(back.scope, first.scope);
});

test("a leaving row whose fade never ends goes after the deadline", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let input = { items: items("a", "b"), listKey: "feed", fades: () => true, animate: true };
    const root = createRoot(() => useFeedListRows(input));
    root.render();
    input = { ...input, items: items("a") };
    root.render();
    await Promise.resolve();
    assert.deepEqual(phases(root.out), ["a:shown", "b:leaving"]);
    mock.timers.tick(LEAVE_DEADLINE_MS - 1);
    await Promise.resolve();
    assert.deepEqual(phases(root.out), ["a:shown", "b:leaving"]);
    mock.timers.tick(1);
    await Promise.resolve();
    assert.deepEqual(phases(root.out), ["a:shown"]);
    root.unmount();
  } finally {
    mock.timers.reset();
  }
});

const PWR = [17.0617, 51.1079];
const KM_LAT = 1 / 111.32;
const KM_LNG = 1 / (111.32 * Math.cos((PWR[1] * Math.PI) / 180));
const post = (id, east = 0) => ({ id, latitude: PWR[1], longitude: PWR[0] + east * KM_LNG, topicList: [] });
const areaAt = (east, radiusKm) => ({ center: [PWR[0] + east * KM_LNG, PWR[1]], radiusKm });

test("after a pan the app's feed shows the posts the map holds and keeps its order", () => {
  const start = areaAt(0, 2);
  const shown = [post("p1", 0), post("p2", 0.7), post("p3", 1.5)];
  let input = {
    activeFeedArea: start,
    activeHubId: "nearby",
    currentUserId: "me",
    displayedSpots: shown,
    feedFollowingOnly: false,
    feedListArea: start,
    feedPreviewArea: null,
    mapSpotsWithMetrics: [...shown, post("p4", 2), post("far", 9 * KM_LAT)],
    preferences: { hideOfficialPosts: false },
    readOnlyGuest: false,
  };
  const root = createRoot(() => useCalmFeed(input));
  root.render();
  assert.deepEqual(ids(root.out.displayedSpots), ["p1", "p2", "p3"]);
  input = { ...input, feedPreviewArea: areaAt(1.5, 1) };
  root.render();
  assert.deepEqual(ids(root.out.displayedSpots), ["p2", "p3", "p4"]);
  // The server's list for the new area lands in its own order; the rows stay.
  const next = areaAt(1.5, 1);
  input = { ...input, activeFeedArea: next, feedListArea: next, feedPreviewArea: null, displayedSpots: [post("p4", 2), post("p3", 1.5), post("p2", 0.7)] };
  root.render();
  assert.deepEqual(ids(root.out.displayedSpots), ["p2", "p3", "p4"]);
});

test("a pan over a map at its cap keeps the cards until the area's own list", () => {
  const start = areaAt(0, 2);
  const shown = [post("p1", 0), post("p2", 0.7)];
  const dense = Array.from({ length: 298 }, (_, index) => post(`d${index}`, 1.5));
  let input = {
    activeFeedArea: start,
    activeHubId: "nearby",
    currentUserId: "me",
    displayedSpots: shown,
    feedFollowingOnly: false,
    feedListArea: start,
    feedPreviewArea: null,
    mapSpotsWithMetrics: [...shown, ...dense],
    preferences: { hideOfficialPosts: false },
    readOnlyGuest: false,
  };
  const root = createRoot(() => useCalmFeed(input));
  root.render();
  const before = root.out.displayedSpots;
  input = { ...input, feedPreviewArea: areaAt(1.5, 1) };
  root.render();
  assert.equal(root.out.displayedSpots, before);
  const next = areaAt(1.5, 1);
  input = { ...input, activeFeedArea: next, feedListArea: next, feedPreviewArea: null, displayedSpots: [post("d0", 1.5), post("p2", 0.7)] };
  root.render();
  assert.deepEqual(ids(root.out.displayedSpots), ["d0", "p2"]);
});
