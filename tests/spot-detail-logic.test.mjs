import assert from "node:assert/strict";
import test from "node:test";

import {
  isSpotOrClusterFeature,
  nearestSpotInReach,
  spotOpenedMetrics,
} from "../src/features/map/spotDetail/spotDetailLogic.ts";

test("spotOpenedMetrics rounds distance and defaults counts", () => {
  assert.deepEqual(
    spotOpenedMetrics({ distanceKm: 1.2345, imageUrl: "a", isMeetup: false }),
    {
      distance_km: 1.23,
      has_image: true,
      is_meetup: false,
      replies_count: 0,
      likes_count: 0,
    },
  );
  assert.equal(
    spotOpenedMetrics({ distanceKm: Number.POSITIVE_INFINITY }).distance_km,
    null,
  );
});

test("isSpotOrClusterFeature accepts spots and clusters only", () => {
  assert.equal(isSpotOrClusterFeature({ properties: { spotId: "a" } }), true);
  assert.equal(isSpotOrClusterFeature({ properties: { cluster_id: 0 } }), true);
  assert.equal(isSpotOrClusterFeature({ properties: { name: "x" } }), false);
  assert.equal(isSpotOrClusterFeature({ properties: null }), false);
});

test("nearestSpotInReach picks the closest within 120 m and skips hidden ids", () => {
  const spots = [
    { id: "a", d: 0.1 },
    { id: "b", d: 0.05 },
    { id: "c", d: 0.5 },
  ];
  const distance = (item) => item.d;
  assert.equal(nearestSpotInReach(spots, distance)?.id, "b");
  assert.equal(nearestSpotInReach(spots, distance, new Set(["b"]))?.id, "a");
  assert.equal(nearestSpotInReach(spots, distance, new Set(["a", "b"])), null);
  assert.equal(nearestSpotInReach([], distance), null);
});
