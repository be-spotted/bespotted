import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { METERS_PER_DEGREE_LATITUDE, METERS_PER_DEGREE_LONGITUDE, placeForPoint } = await import(
  "../src/features/map/placeHubs.ts"
);
const { placingCircles } = await import("../src/features/map/placingCircles.ts");

const CENTER = { latitude: 51.1083, longitude: 17.0605 };
const at = (north, east = 0) => ({
  latitude: CENTER.latitude + north / METERS_PER_DEGREE_LATITUDE,
  longitude:
    CENTER.longitude + east / (METERS_PER_DEGREE_LONGITUDE * Math.cos((CENTER.latitude * Math.PI) / 180)),
});
const custom = (id, radiusMeters, north = 0, east = 0) => ({
  id,
  kind: "custom",
  name: id,
  sourceName: null,
  radiusMeters,
  ...at(north, east),
});

// A campus with buildings inside it, and a place across the river.
const campus = custom("campus", 520);
const a1 = custom("a1", 80, -60, 120);
const c13 = custom("c13", 90, -45, -40);
const d20 = custom("d20", 80, 300, 200);
const river = custom("river", 100, 0, 1200);
const overrides = [campus, a1, c13, d20, river];
const ids = (circles) => circles.map((circle) => circle.id);

test("a point in a building goes to the building, not the campus around it", () => {
  assert.equal(placeForPoint(at(-60, 120), [], overrides)?.id, "custom:a1");
  assert.equal(placeForPoint(at(-45, -40), [], overrides)?.id, "custom:c13");
  // On the campus, outside every building.
  assert.equal(placeForPoint(at(150, -300), [], overrides)?.id, "custom:campus");
  assert.equal(placeForPoint(at(0, 900), [], overrides), null);
});

test("in a building, the campus and the other buildings show, the building itself is left out", () => {
  const shown = ids(placingCircles(at(-60, 120), overrides, "a1"));
  assert.deepEqual(shown.sort(), ["c13", "campus", "d20"]);
});

test("on the campus outside a building, every building of the campus shows", () => {
  const shown = ids(placingCircles(at(150, -300), overrides, "campus"));
  assert.deepEqual(shown.sort(), ["a1", "c13", "d20"]);
});

test("outside every circle, only the circles whose edge is near show", () => {
  // 100 m past the campus edge on the river side: the campus is near, its
  // buildings far, the river place 580 m away is not.
  const shown = ids(placingCircles(at(0, 620), overrides, null));
  assert.deepEqual(shown, ["campus"]);
  assert.deepEqual(placingCircles(at(0, 620), overrides, null, 50), []);
});

test("the nearest edge comes first", () => {
  const shown = ids(placingCircles(at(-60, 120), overrides, "a1"));
  assert.equal(shown[0], "campus");
  assert.equal(shown[1], "c13");
});

test("renamed and hidden tile places and nameless circles never show", () => {
  const extra = [
    { ...custom("renamed", 0), kind: "rename", radiusMeters: null },
    { ...custom("hidden", 0), kind: "hidden", radiusMeters: null },
    { ...custom("nameless", 60, 10, 10), name: null },
  ];
  assert.deepEqual(ids(placingCircles(at(0, 0), [...extra, campus], null)), ["campus"]);
});
