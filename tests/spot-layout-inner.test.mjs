import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { levelForZoom } = await import("../src/features/map/mapLevels.ts");
const { METERS_PER_DEGREE_LATITUDE, METERS_PER_DEGREE_LONGITUDE } = await import("../src/features/map/placeHubs.ts");
const { spotLayout } = await import("../src/features/map/spotLayout.ts");
const { planGroupTransition, transitionMarkersOf } = await import("../src/features/map/groupTransitionPlan.ts");

const MIN_ZOOM = 10.36;
const CENTER = { latitude: 51.1083, longitude: 17.0605 };
const at = (east, north) => ({
  latitude: CENTER.latitude + north / METERS_PER_DEGREE_LATITUDE,
  longitude: CENTER.longitude + east / (METERS_PER_DEGREE_LONGITUDE * Math.cos((CENTER.latitude * Math.PI) / 180)),
});
const spot = (id, east, north) => ({ id, ...at(east, north) });
const custom = (id, east, north, radiusMeters) => ({
  id,
  kind: "custom",
  name: id,
  sourceName: null,
  ...at(east, north),
  radiusMeters,
});

// A campus with two buildings about 400 m apart, so their hubs do not merge
// at zoom 15, and a place without children 2 km away.
const campus = custom("campus", 0, 0, 520);
const west = custom("west", -200, 0, 60);
const east = custom("east", 200, 0, 60);
const solo = custom("solo", 2000, 0, 80);
const overrides = [campus, west, east, solo];

const spots = [
  spot("w1", -200, 5),
  spot("w2", -195, -5),
  spot("e1", 200, 0),
  spot("e2", 205, 5),
  spot("e3", 195, -5),
  // Inside the campus, outside both buildings.
  spot("lone", 0, 150),
  spot("pair1", 0, -150),
  spot("pair2", 10, -155),
  spot("s1", 2000, 5),
  spot("s2", 2005, 0),
];

const layoutAt = (zoom, extra = {}) =>
  spotLayout({ level: levelForZoom(zoom, null), spots, places: [], overrides, scale: { minZoom: 6, cityZoom: MIN_ZOOM }, ...extra });

const groupsOf = (layout) =>
  Object.fromEntries(layout.groups.map((group) => [group.id, group.spots.map((item) => item.id)]));

test("at the hubs level a parent holds its own posts and its children's", () => {
  const layout = layoutAt(14.5);
  assert.equal(layout.level, "hubs");
  const groups = groupsOf(layout);
  assert.deepEqual(groups["place:custom:campus"], ["e1", "e2", "e3", "lone", "pair1", "pair2", "w1", "w2"]);
  assert.deepEqual(groups["place:custom:solo"], ["s1", "s2"]);
  assert.equal(groups["place:custom:west"], undefined);
  assert.equal(groups["place:custom:east"], undefined);
  assert.deepEqual(layout.pins, []);
});

test("the far levels count a parent's whole tree too", () => {
  for (const zoom of [MIN_ZOOM, 13]) {
    const campusGroup = layoutAt(zoom).groups.find((group) => group.spots.some((item) => item.id === "w1"));
    assert.ok(["e1", "lone", "pair1"].every((id) => campusGroup.spots.some((item) => item.id === id)));
  }
});

test("at the inner level a parent steps aside for its children", () => {
  const layout = layoutAt(15.4);
  assert.equal(layout.level, "inner");
  const groups = groupsOf(layout);
  assert.equal(groups["place:custom:campus"], undefined);
  assert.deepEqual(groups["place:custom:west"], ["w1", "w2"]);
  assert.deepEqual(groups["place:custom:east"], ["e1", "e2", "e3"]);
  // Its other posts follow the rules of free posts: a pin and a small group.
  assert.deepEqual(layout.pins.map((item) => item.id), ["lone"]);
  const free = layout.groups.find((group) => group.kind === "free");
  assert.deepEqual(free.spots.map((item) => item.id), ["pair1", "pair2"]);
});

test("a place without children looks the same at the hubs and inner levels", () => {
  const before = layoutAt(14.5).groups.find((group) => group.id === "place:custom:solo");
  const after = layoutAt(15.4).groups.find((group) => group.id === "place:custom:solo");
  assert.deepEqual(after, before);
});

test("a child with a single post shows it as a pin", () => {
  const layout = layoutAt(15.4, { spots: spots.filter((item) => item.id !== "w2") });
  assert.equal(groupsOf(layout)["place:custom:west"], undefined);
  assert.ok(layout.pins.some((item) => item.id === "w1"));
});

test("a child with children of its own steps aside too, without another level", () => {
  const room = custom("room", 200, 0, 20);
  const extra = { overrides: [...overrides, room] };
  const inner = groupsOf(layoutAt(15.4, extra));
  assert.equal(inner["place:custom:east"], undefined);
  assert.deepEqual(inner["place:custom:room"], ["e1", "e2", "e3"]);
  const hubs = groupsOf(layoutAt(14.5, extra));
  assert.equal(hubs["place:custom:campus"].length, 8);
});

test("the spots level is all pins", () => {
  const layout = layoutAt(16.2);
  assert.equal(layout.groups.length, 0);
  assert.equal(layout.pins.length, spots.length);
});

test("without children nothing changes between the hubs and inner levels", () => {
  const flat = { overrides: [campus, solo] };
  assert.deepEqual(groupsOf(layoutAt(15.4, flat)), groupsOf(layoutAt(14.5, flat)));
});

test("the parent's square splits into its children and pins, and merges back", () => {
  const hubs = transitionMarkersOf(layoutAt(14.5));
  const inner = transitionMarkersOf(layoutAt(15.4));
  const split = planGroupTransition(hubs, inner);
  assert.equal(split.mode, "move");
  const byKey = new Map(split.motions.map((motion) => [motion.marker.key, motion]));
  const anchor = { latitude: campus.latitude, longitude: campus.longitude, offset: [0, 0] };
  for (const key of ["place:custom:west", "place:custom:east", "lone", "free:pair1"]) {
    const motion = byKey.get(key);
    assert.equal(motion?.kind, "split", key);
    assert.deepEqual(motion.from, anchor, key);
  }
  assert.equal(byKey.get("place:custom:campus")?.kind, "disappear");
  assert.equal(byKey.has("place:custom:solo"), false);

  const merge = planGroupTransition(inner, hubs);
  const back = new Map(merge.motions.map((motion) => [motion.marker.key, motion]));
  for (const key of ["place:custom:west", "place:custom:east", "lone", "free:pair1"]) {
    assert.equal(back.get(key)?.kind, "merge", key);
    assert.deepEqual(back.get(key).to, anchor, key);
  }
  assert.equal(back.get("place:custom:campus")?.kind, "appear");
  assert.equal(back.has("place:custom:solo"), false);
});

test("outside opened parents the inner level keeps the hubs level's groups", () => {
  // Two tile places 350 m apart merge at zoom 14 but not at 15, and two
  // posts 150 m apart share a square at zoom 14 but not at 15.
  const park = { id: "park", name: "Park", green: true, ...at(0, -3000) };
  const cafe = { id: "cafe", name: "Cafe", green: false, ...at(350, -3000) };
  const extra = [
    spot("k1", 0, -3000),
    spot("k2", 5, -3005),
    spot("c1", 350, -3000),
    spot("c2", 355, -3005),
    spot("f1", -3000, 0),
    spot("f2", -3000, 150),
  ];
  const input = { spots: [...spots, ...extra], places: [park, cafe] };
  const hubs = groupsOf(layoutAt(14.5, input));
  const inner = groupsOf(layoutAt(15.4, input));
  assert.deepEqual(hubs["place:park"], ["c1", "c2", "k1", "k2"]);
  for (const id of ["place:park", "place:custom:solo", "free:f1"]) assert.deepEqual(inner[id], hubs[id], id);
  assert.equal(inner["place:cafe"], undefined);
});

test("a tile place inside a parent keeps its posts outside the parent's circle", () => {
  // The cafe sits inside the campus edge; its two posts lie just outside.
  const cafe = { id: "cafe", name: "Cafe", green: false, ...at(0, 500) };
  const outside = [spot("o1", 0, 540), spot("o2", 10, 545)];
  const input = { spots: [...spots, ...outside], places: [cafe] };
  for (const zoom of [14.5, 15.4]) {
    const groups = groupsOf(layoutAt(zoom, input));
    assert.ok(!(groups["place:custom:campus"] ?? []).includes("o1"), String(zoom));
  }
});
