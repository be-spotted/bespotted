import assert from "node:assert/strict";
import test from "node:test";

import {
  areSpotListsEqual,
  distanceCursorForSpot,
  feedPageCursor,
  limitFeedSpots,
  MAX_IN_MEMORY_FEED_QUERIES,
  setBoundedFeedCache,
  spotListFingerprint,
} from "../src/features/spots/spotList.ts";

const baseSpot = {
  id: "spot-1",
  latitude: 52.2297,
  longitude: 21.0122,
  caption: "Kawa po sąsiedzku",
  topics: "kawa",
  isMeetup: false,
  authorId: "user-1",
  authorName: "Ala",
  createdAt: "2026-07-10T08:00:00Z",
};

test("equal spot lists produce stable fingerprints", () => {
  const copy = { ...baseSpot };
  assert.equal(spotListFingerprint(baseSpot), spotListFingerprint(copy));
  assert.equal(areSpotListsEqual([baseSpot], [copy]), true);
});

test("distance cursor is stable and feed memory remains bounded", () => {
  assert.deepEqual(distanceCursorForSpot(baseSpot, [21, 52]), {
    distance: (52.2297 - 52) ** 2 + ((21.0122 - 21) * Math.cos((52 * Math.PI) / 180)) ** 2,
    createdAt: baseSpot.createdAt,
    id: baseSpot.id,
  });
  const spots = Array.from({ length: 10 }, (_, index) => ({
    ...baseSpot,
    id: `spot-${index}`,
  }));
  assert.deepEqual(
    limitFeedSpots(spots, 3).map((spot) => spot.id),
    ["spot-7", "spot-8", "spot-9"],
  );

  const cache = new Map();
  for (let index = 0; index < MAX_IN_MEMORY_FEED_QUERIES + 2; index += 1) {
    setBoundedFeedCache(cache, `query-${index}`, spots);
  }
  assert.equal(cache.size, MAX_IN_MEMORY_FEED_QUERIES);
  assert.equal(cache.has("query-0"), false);
});

test("the next nearby page starts after the furthest spot of the server page", () => {
  const near = { ...baseSpot, id: "near", latitude: 52.001, createdAt: "2026-07-10T07:00:00Z" };
  const far = { ...baseSpot, id: "far", latitude: 52.01, createdAt: "2026-07-10T09:00:00Z" };
  const expected = distanceCursorForSpot(far, [21, 52]);
  assert.deepEqual(feedPageCursor([near, far], [21, 52]), {
    cursorDistance: expected.distance,
    cursorBefore: far.createdAt,
    cursorId: far.id,
  });
  assert.deepEqual(feedPageCursor([far, near], null), { cursorBefore: near.createdAt });
  assert.equal(feedPageCursor([], [21, 52]), null);
});

test("visible interaction state invalidates list equality", () => {
  assert.equal(
    areSpotListsEqual([baseSpot], [{ ...baseSpot, saved: true }]),
    false,
  );
  assert.equal(
    areSpotListsEqual([baseSpot], [{ ...baseSpot, repliesCount: 1 }]),
    false,
  );
  assert.equal(areSpotListsEqual([baseSpot], []), false);
});
