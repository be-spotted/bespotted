import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { circleBounds, circleRing, clampHubRadius, bearingBetween, pointAtBearing } = await import(
  "../src/features/map/hubCircle.ts"
);
const { hubReachMeters, metersBetween, placeForPoint, spotsJoiningCustomPlace } = await import(
  "../src/features/map/placeHubs.ts"
);

const wroclaw = { latitude: 51.1079, longitude: 17.0385 };

// Great-circle distance, independent of the hub rules' flat scale.
const haversine = (a, b) => {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.sqrt(h));
};

test("a circle ring is closed and has one point per step", () => {
  const ring = circleRing(wroclaw, 120, 32);
  assert.equal(ring.length, 33);
  assert.deepEqual(ring[0], ring[32]);
});

test("every ring point sits at the radius in real meters at Wroclaw latitude", () => {
  for (const radius of [30, 120, 1000]) {
    for (const [longitude, latitude] of circleRing(wroclaw, radius)) {
      const meters = haversine(wroclaw, { latitude, longitude });
      assert.ok(Math.abs(meters - radius) / radius < 0.02, `${radius} m came out as ${meters.toFixed(1)} m`);
    }
  }
});

test("the ring edge is exactly where the hub rules stop counting", () => {
  for (const [longitude, latitude] of circleRing(wroclaw, 250, 16)) {
    assert.ok(Math.abs(metersBetween(wroclaw, { latitude, longitude }) - 250) < 0.5);
  }
});

test("bearings round trip through pointAtBearing", () => {
  const point = pointAtBearing(wroclaw, 200, Math.PI / 3);
  assert.ok(Math.abs(bearingBetween(wroclaw, point) - Math.PI / 3) < 1e-9);
});

test("bounds hold the whole ring", () => {
  const [[west, south], [east, north]] = circleBounds(wroclaw, 400);
  for (const [longitude, latitude] of circleRing(wroclaw, 400)) {
    assert.ok(longitude >= west - 1e-9 && longitude <= east + 1e-9);
    assert.ok(latitude >= south - 1e-9 && latitude <= north + 1e-9);
  }
});

test("a hub radius stays within 30 to 1000 m in whole meters", () => {
  assert.equal(clampHubRadius(4), 30);
  assert.equal(clampHubRadius(120.4), 120);
  assert.equal(clampHubRadius(5000), 1000);
});

test("a hub's reach matches the rule placeForPoint applies", () => {
  const park = { id: "p", name: "Park", green: true, ...wroclaw };
  const cafe = { id: "c", name: "Cafe", green: false, latitude: 51.12, longitude: 17.06 };
  assert.equal(hubReachMeters(park), 200);
  assert.equal(hubReachMeters(cafe), 90);
  assert.equal(hubReachMeters({ ...cafe, radiusMeters: 340 }), 340);
  const inside = pointAtBearing(park, hubReachMeters(park) - 2, 1);
  const outside = pointAtBearing(park, hubReachMeters(park) + 2, 1);
  assert.equal(placeForPoint(inside, [park])?.id, "p");
  assert.equal(placeForPoint(outside, [park]), null);
});

test("an added place counts the spots it would take from the others", () => {
  const custom = (id, center, radiusMeters, name = id) => ({
    id,
    kind: "custom",
    name,
    sourceName: null,
    latitude: center.latitude,
    longitude: center.longitude,
    radiusMeters,
  });
  const spots = [0, 40, 100, 150, 300].map((meters) => pointAtBearing(wroclaw, meters, Math.PI / 2));
  assert.equal(spotsJoiningCustomPlace(spots, custom("draft", wroclaw, 120, ""), []), 3);
  // A smaller place inside the draft keeps every spot in its own circle, the
  // one 40 m from the draft's center on its edge too.
  const neighbour = custom("n", spots[2], 60);
  assert.equal(spotsJoiningCustomPlace(spots, custom("draft", wroclaw, 200), [neighbour]), 1);
  // Editing a saved place ignores its own old copy.
  assert.equal(spotsJoiningCustomPlace(spots, custom("n", wroclaw, 200), [neighbour]), 4);
});
