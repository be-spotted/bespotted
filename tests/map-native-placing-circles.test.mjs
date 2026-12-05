import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { METERS_PER_DEGREE_LATITUDE, METERS_PER_DEGREE_LONGITUDE, metersBetween, placeForPoint } = await import(
  "../src/features/map/placeHubs.ts"
);
const { placingCircleShapes } = await import("../src/features/map/view/placingCircleShapes.ts");

const CENTER = { latitude: 51.1083, longitude: 17.0605 };
const at = (north, east = 0) => ({
  latitude: CENTER.latitude + north / METERS_PER_DEGREE_LATITUDE,
  longitude: CENTER.longitude + east / (METERS_PER_DEGREE_LONGITUDE * Math.cos((CENTER.latitude * Math.PI) / 180)),
});
const custom = (id, radiusMeters, north = 0, east = 0) => ({ id, kind: "custom", name: id, sourceName: null, radiusMeters, ...at(north, east) });
const lngLat = ({ latitude, longitude }) => [longitude, latitude];

const campus = custom("campus", 520);
const a1 = custom("a1", 80, -60, 120);
const river = custom("river", 100, 0, 1200);
const overrides = [campus, a1, river];

test("the place the pin lands in gets the reach circle and the label in front", () => {
  const point = at(-60, 120);
  const target = placeForPoint(point, [], overrides);
  const shapes = placingCircleShapes(lngLat(point), overrides, target);
  const tones = shapes.data.features.map((feature) => [feature.id, feature.properties.tone]);
  assert.deepEqual(tones[0], ["range|custom:a1", "range"]);
  assert.ok(tones.slice(1).every(([, tone]) => tone === "other"));
  assert.ok(!shapes.circledHubIds.includes("place:custom:a1"));
  assert.ok(shapes.circledHubIds.includes("place:custom:campus"));
  assert.deepEqual(
    shapes.labels.map((label) => [label.name, label.target]),
    [["a1", true], ...shapes.labels.slice(1).map((label) => [label.name, false])],
  );
});

test("each label hangs from its circle's bottom edge", () => {
  const shapes = placingCircleShapes(lngLat(at(150, -300)), overrides, placeForPoint(at(150, -300), [], overrides));
  for (const label of shapes.labels) {
    const circle = overrides.find((item) => label.id === item.id || label.id === `custom:${item.id}`);
    const [longitude, latitude] = label.coordinate;
    assert.ok(latitude < circle.latitude);
    assert.ok(Math.abs(metersBetween({ latitude, longitude }, circle) - circle.radiusMeters) < 1);
  }
});

test("a ring closes on itself, and a pin with no place shows only the places near it", () => {
  const shapes = placingCircleShapes(lngLat(at(0, 1500)), overrides, null);
  assert.deepEqual(shapes.labels.map((label) => label.id), ["river"]);
  const ring = shapes.data.features[0].geometry.coordinates[0];
  assert.deepEqual(ring[0], ring.at(-1));
});
