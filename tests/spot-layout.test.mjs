import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { levelForZoom } = await import("../src/features/map/mapLevels.ts");
const { spotLayout } = await import("../src/features/map/spotLayout.ts");

const MIN_ZOOM = 10.36;
const spot = (id, latitude, longitude) => ({ id, latitude, longitude });
const park = { id: "park", name: "Park", green: true, latitude: 51.1079, longitude: 17.0617 };
const cafe = { id: "cafe", name: "Kawiarnia", green: false, latitude: 51.1079, longitude: 17.0633 };
const campus = {
  id: "campus",
  kind: "custom",
  name: "Kampus",
  sourceName: null,
  latitude: 51.1079,
  longitude: 17.0617,
  radiusMeters: 330,
};
const lab = { ...campus, id: "lab", name: "Lab", latitude: 51.1085, longitude: 17.062, radiusMeters: 30 };

const spots = [
  spot("p1", 51.10792, 17.06172),
  spot("p2", 51.10788, 17.06168),
  spot("c1", 51.10791, 17.06331),
  spot("c2", 51.10789, 17.06329),
  // Around 150 m east of the campus edge, close together.
  spot("e1", 51.1079, 17.0685),
  spot("e2", 51.10795, 17.0687),
  spot("e3", 51.1078, 17.0689),
  // Far from everything.
  spot("far", 51.2, 17.3),
];

const layoutAt = (zoom, input = spots, extra = {}) =>
  spotLayout({
    level: levelForZoom(zoom, null),
    spots: input,
    places: [park, cafe],
    overrides: [campus],
    scale: { minZoom: 6, cityZoom: MIN_ZOOM },
    ...extra,
  });

const summary = (layout) => ({
  level: layout.level,
  groups: layout.groups.map((group) => [group.id, group.latitude, group.longitude, group.spots.map((item) => item.id)]),
  pins: layout.pins.map((item) => item.id),
});

const shuffled = (list, seed) => {
  const copy = [...list];
  let state = seed;
  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    const other = state % (index + 1);
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
};

test("the same members at any zoom within a level", () => {
  for (const zooms of [[MIN_ZOOM, 12, 12.49], [12.5, 13, 13.99], [14, 14.6, 14.99], [15, 15.4, 15.99], [16, 17, 18]]) {
    const [first, ...rest] = zooms.map((zoom) => summary(layoutAt(zoom)));
    for (const other of rest) assert.deepEqual(other, first);
  }
});

test("every group sits on its place or on one of its posts", () => {
  for (const zoom of [MIN_ZOOM, 13, 14, 16]) {
    for (const group of layoutAt(zoom).groups) {
      const onPlace = group.place && group.latitude === group.place.latitude && group.longitude === group.place.longitude;
      const onPost = group.spots.some((item) => item.latitude === group.latitude && item.longitude === group.longitude);
      assert.ok(onPlace || (!group.place && onPost), group.id);
      assert.ok(group.spots.length >= 2, group.id);
    }
  }
});

test("a far post is a pin at every level", () => {
  for (const zoom of [MIN_ZOOM, 13, 14, 16]) {
    assert.ok(layoutAt(zoom).pins.some((item) => item.id === "far"));
  }
});

test("every post is a pin or in exactly one group", () => {
  for (const zoom of [MIN_ZOOM, 13, 14, 16]) {
    const layout = layoutAt(zoom);
    const ids = [...layout.pins, ...layout.groups.flatMap((group) => group.spots)].map((item) => item.id);
    assert.deepEqual([...ids].sort(), spots.map((item) => item.id).sort());
  }
});

test("areas and districts use only admin places, never tile places", () => {
  for (const zoom of [MIN_ZOOM, 13]) {
    const withTiles = summary(layoutAt(zoom));
    const withoutTiles = summary(layoutAt(zoom, spots, { places: [] }));
    assert.deepEqual(withTiles, withoutTiles);
    assert.ok(withTiles.groups.some(([id]) => id === "place:custom:campus"));
    assert.ok(!withTiles.groups.some(([id]) => id === "place:park" || id === "place:cafe"));
  }
});

test("districts measure their groups at zoom 13, finer than areas", () => {
  // About 1 km apart: one square at the min zoom, two at zoom 13.
  const west = [spot("w1", 51.13, 17.0), spot("w2", 51.1301, 17.0002)];
  const east = [spot("x1", 51.13, 17.014), spot("x2", 51.1301, 17.0142)];
  const input = [...west, ...east];
  const areas = layoutAt(MIN_ZOOM, input, { overrides: [] });
  const districts = layoutAt(13, input, { overrides: [] });
  assert.equal(areas.groups.length, 1);
  assert.deepEqual(districts.groups.map((group) => group.kind), ["district", "district"]);
  assert.ok(districts.groups.every((group) => group.id.startsWith("district:")));
});

test("areas show only top-level admin places", () => {
  const layout = layoutAt(MIN_ZOOM, [...spots, spot("l1", 51.1085, 17.062), spot("l2", 51.10851, 17.06201)], {
    overrides: [campus, lab],
  });
  const ids = layout.groups.map((group) => group.id);
  assert.ok(!ids.includes("place:custom:lab"));
  const campusGroup = layout.groups.find((group) => group.id === "place:custom:campus");
  assert.ok(campusGroup.spots.some((item) => item.id === "l1"));
});

test("posts away from places form a group on their most central post", () => {
  const layout = layoutAt(14, spots, { overrides: [] });
  const free = layout.groups.find((group) => group.kind === "free");
  assert.deepEqual(free.spots.map((item) => item.id), ["e1", "e2", "e3"]);
  assert.equal(free.id, "free:e2");
  assert.deepEqual([free.latitude, free.longitude], [51.10795, 17.0687]);
});

test("hub merging is decided at zoom 14", () => {
  // Park and cafe are about 110 m apart: their markers overlap at zoom 14.
  const layout = layoutAt(14.9, spots, { overrides: [] });
  const places = layout.groups.filter((group) => group.kind === "place");
  assert.equal(places.length, 1);
  assert.deepEqual(places[0].spots.map((item) => item.id), ["c1", "c2", "p1", "p2"]);
});

test("the spots level has only pins", () => {
  const layout = layoutAt(16);
  assert.equal(layout.groups.length, 0);
  assert.equal(layout.pins.length, spots.length);
});

test("shuffled input gives the same layout", () => {
  for (const zoom of [MIN_ZOOM, 13, 14, 16]) {
    const base = summary(layoutAt(zoom));
    for (const seed of [1, 7, 42]) assert.deepEqual(summary(layoutAt(zoom, shuffled(spots, seed))), base);
  }
});

test("a lone post stays a pin, a group needs two", () => {
  const layout = layoutAt(14, [spot("a", 51.0, 17.0), spot("b", 51.05, 17.05)], { overrides: [] });
  assert.equal(layout.groups.length, 0);
  assert.equal(layout.pins.length, 2);
});

test("a place and another group that would cover each other merge into the larger", () => {
  const layout = layoutAt(MIN_ZOOM);
  assert.equal(layout.groups.length, 1);
  assert.equal(layout.groups[0].id, "place:custom:campus");
  assert.equal(layout.groups[0].spots.length, 7);
  const crowd = [0, 1, 2, 3, 4, 5].map((index) => spot(`n${index}`, 51.1079, 17.0685 + index * 0.0002));
  const bigger = layoutAt(MIN_ZOOM, [...spots, ...crowd]);
  const winner = bigger.groups.find((group) => group.spots.some((item) => item.id === "p1"));
  assert.equal(winner.kind, "area");
  assert.equal(winner.place, null);
  assert.equal(winner.spots.length, 13);
  assert.ok(winner.spots.some((item) => item.latitude === winner.latitude && item.longitude === winner.longitude));
});

// Grouping is greedy, but a pick only changes posts within the radius, so a
// post out of reach of every group leaves them as they were (the map keeps
// loading posts at its edges).
test("a post arriving out of reach of every group changes no group", () => {
  const arrived = [...spots, spot("new", 51.0, 16.8)];
  for (const zoom of [MIN_ZOOM, 13, 14, 16]) {
    const before = summary(layoutAt(zoom));
    const after = summary(layoutAt(zoom, arrived));
    assert.deepEqual(after.groups, before.groups, `zoom ${zoom}`);
    assert.deepEqual(after.pins, [...before.pins, "new"].sort(), `zoom ${zoom}`);
  }
});

test("posts a hair inside the group radius share a square and a hair outside do not", () => {
  // At the hubs level (zoom 14) the radius is 72 world pixels; one degree of
  // longitude is 512 * 2^14 / 360 of them.
  const perDegree = (512 * 2 ** 14) / 360;
  const pair = (pixels) => [spot("a", 51.12, 16.9), spot("b", 51.12, 16.9 + pixels / perDegree)];
  const at = (pixels) =>
    spotLayout({ level: "hubs", spots: pair(pixels), places: [], overrides: [], scale: { minZoom: MIN_ZOOM, cityZoom: 11 } });
  for (const pixels of [71, 72 - 1e-8]) {
    const layout = at(pixels);
    assert.deepEqual(layout.groups.map((group) => group.spots.map((s) => s.id)), [["a", "b"]], `${pixels}`);
    assert.deepEqual(layout.pins, [], `${pixels}`);
  }
  for (const pixels of [72 + 1e-8, 73]) {
    const layout = at(pixels);
    assert.deepEqual(layout.groups, [], `${pixels}`);
    assert.deepEqual(layout.pins.map((s) => s.id), ["a", "b"], `${pixels}`);
  }
});

test("three hundred posts within one radius make one square with all of them", () => {
  const dense = Array.from({ length: 300 }, (_, index) =>
    spot(`d${String(index).padStart(3, "0")}`, 51.11 + ((index * 37) % 100) * 1e-5, 17.03 + ((index * 53) % 100) * 1e-5),
  );
  const layout = spotLayout({ level: "districts", spots: dense, places: [], overrides: [], scale: { minZoom: MIN_ZOOM, cityZoom: 11 } });
  assert.equal(layout.groups.length, 1);
  assert.equal(layout.groups[0].spots.length, 300);
  assert.deepEqual(layout.groups[0].spots.map((s) => s.id), dense.map((s) => s.id));
});
