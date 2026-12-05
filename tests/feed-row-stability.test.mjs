import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { reuseSpotMetrics } = await import("../src/features/map/feed/spotMetrics.ts");
const { createFeedVideoGate, spotIdsAroundViewport } = await import(
  "../src/features/map/feed/feedVideoGate.ts"
);

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const spot = (id, extra = {}) => ({
  id,
  latitude: 52,
  longitude: 21,
  caption: `caption ${id}`,
  topics: "kawa",
  isMeetup: false,
  authorId: `author-${id}`,
  authorName: "Ala",
  createdAt: "2026-11-03T10:00:00.000Z",
  likesCount: 0,
  liked: false,
  ...extra,
});

const distance = (km) => () => km;

test("a page append keeps the row objects of spots that did not change", () => {
  const first = reuseSpotMetrics([spot("a"), spot("b")], distance(1), new Map());
  const rebuilt = [spot("a"), spot("b"), spot("c")];
  const next = reuseSpotMetrics(rebuilt, distance(1), first.entries);

  assert.equal(next.list[0], first.list[0]);
  assert.equal(next.list[1], first.list[1]);
  assert.equal(next.list[2].id, "c");
});

test("a like gives only that spot a new row object with the new values", () => {
  const first = reuseSpotMetrics([spot("a"), spot("b")], distance(1), new Map());
  const next = reuseSpotMetrics(
    [spot("a", { liked: true, likesCount: 1 }), spot("b")],
    distance(1),
    first.entries,
  );

  assert.notEqual(next.list[0], first.list[0]);
  assert.equal(next.list[0].liked, true);
  assert.equal(next.list[0].likesCount, 1);
  assert.equal(next.list[1], first.list[1]);
});

test("a field removed from a spot is not hidden by the cached metrics", () => {
  const first = reuseSpotMetrics([spot("a", { mediaUrl: "/m.jpg" })], distance(1), new Map());
  const next = reuseSpotMetrics([spot("a")], distance(1), first.entries);

  assert.equal(next.list[0].mediaUrl, undefined);
});

test("a location change updates the distance and reuses the search metrics", () => {
  const first = reuseSpotMetrics([spot("a")], distance(1), new Map());
  const next = reuseSpotMetrics([spot("a")], distance(2), first.entries);

  assert.notEqual(next.list[0], first.list[0]);
  assert.equal(next.list[0].distanceKm, 2);
  assert.equal(next.list[0].searchableTokens, first.list[0].searchableTokens);
});

test("spots that left the feed are dropped from the metrics cache", () => {
  const first = reuseSpotMetrics([spot("a"), spot("b")], distance(1), new Map());
  const next = reuseSpotMetrics([spot("b")], distance(1), first.entries);

  assert.deepEqual([...next.entries.keys()], ["b"]);
});

test("video players stay open only around the viewable rows", () => {
  const spots = ["a", "b", "c", "d", "e", "f", "g"].map((id) => ({ id }));

  assert.deepEqual([...spotIdsAroundViewport(spots, [3])], ["b", "c", "d", "e", "f"]);
  assert.deepEqual([...spotIdsAroundViewport(spots, [0])], ["a", "b", "c"]);
  assert.deepEqual([...spotIdsAroundViewport(spots, [5, 6])], ["d", "e", "f", "g"]);
  assert.deepEqual([...spotIdsAroundViewport(spots, [])], []);
});

test("the video gate notifies subscribers and stops after they leave", () => {
  const gate = createFeedVideoGate(new Set(["a"]));
  let calls = 0;
  const unsubscribe = gate.subscribe(() => {
    calls += 1;
  });

  assert.equal(gate.isOpen("a"), true);
  gate.setOpenIds(new Set(["b"]));
  assert.equal(calls, 1);
  assert.equal(gate.isOpen("a"), false);
  assert.equal(gate.isOpen("b"), true);
  unsubscribe();
  gate.setOpenIds(new Set());
  assert.equal(calls, 1);
});

test("feed rows are memoized and the list passes no inline component types", () => {
  const row = source("src/features/map/view/FeedSpotItem.tsx");
  const list = source("src/features/map/view/FeedList.tsx");

  assert.match(row, /export const FeedSpotItem = React\.memo\(/);
  assert.doesNotMatch(list, /ItemSeparatorComponent=\{\(\)/);
  assert.doesNotMatch(list, /ListFooterComponent=\{\(\)/);
  assert.doesNotMatch(list, /ListEmptyComponent=\{\(\)/);
  assert.doesNotMatch(list, /renderItem=\{\(/);
});
