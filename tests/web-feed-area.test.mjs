import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { feedAreaFromBounds, isInFeedArea } = await import(
  "../src/features/map/feed/feedArea.ts"
);

const warsaw = { west: 20.9, south: 52.2, east: 21.1, north: 52.3 };

test("the area covers the whole view from a rounded center", () => {
  const area = feedAreaFromBounds(warsaw);
  assert.deepEqual(area.center, [21, 52.25]);
  assert.equal(isInFeedArea({ longitude: 20.9, latitude: 52.2 }, area), true);
  assert.equal(isInFeedArea({ longitude: 21.1, latitude: 52.3 }, area), true);
  assert.equal(isInFeedArea({ longitude: 19.94, latitude: 50.06 }, area), false);
});

test("the radius stays inside the range the API accepts", () => {
  assert.equal(
    feedAreaFromBounds({ west: 21, south: 52, east: 21.0001, north: 52.0001 }).radiusKm,
    0.5,
  );
  assert.equal(feedAreaFromBounds({ west: 14, south: 49, east: 24, north: 55 }).radiusKm, 80);
});
