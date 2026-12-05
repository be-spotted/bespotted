import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { GROUP_ZOOM_MAX, groupTap } = await import("../src/features/map/groupTap.ts");
const { spotLayout } = await import("../src/features/map/spotLayout.ts");

const SCALE = { minZoom: 5.85, cityZoom: 10.36 };
const spot = (id, latitude, longitude) => ({ id, latitude, longitude });
// A spread cluster in the centre of Wrocław, a tight pair, a hub's posts.
const spots = [
  spot("c1", 51.11, 17.03),
  spot("c2", 51.112, 17.036),
  spot("c3", 51.106, 17.025),
  spot("c4", 51.1105, 17.0405),
  spot("p1", 51.1301, 17.0601),
  spot("p2", 51.13015, 17.06015),
  spot("h1", 51.1075, 17.0605),
  spot("h2", 51.1077, 17.0608),
];
const campus = { id: "pwr", kind: "custom", name: "PWR", sourceName: null, latitude: 51.1076, longitude: 17.0606, radiusMeters: 300 };
const layouts = new Map(
  ["areas", "districts", "hubs", "inner", "spots"].map((level) => [
    level,
    spotLayout({ level, spots, places: [], overrides: [campus], scale: SCALE }),
  ]),
);
const groupWith = (level, id) => layouts.get(level).groups.find((group) => group.spots.some((item) => item.id === id));

test("a square without a name zooms in past the next level where it splits", () => {
  const area = groupWith("areas", "c1");
  assert.equal(area.place, null);
  const tap = groupTap(area, "areas", layouts);
  assert.equal(tap.kind, "zoom");
  assert.ok(tap.minZoom >= 12.8 && tap.minZoom <= GROUP_ZOOM_MAX, String(tap.minZoom));
});

test("never past the start of the spots level", () => {
  for (const level of ["areas", "districts", "hubs", "inner"]) {
    for (const group of layouts.get(level).groups) {
      const tap = groupTap(group, level, layouts);
      if (tap.kind === "zoom") assert.ok(tap.minZoom <= GROUP_ZOOM_MAX && tap.minZoom === Math.min(tap.minZoom, 16.3));
    }
  }
  assert.equal(GROUP_ZOOM_MAX, 16.3);
});

test("a named hub opens its list at every level it stands as itself", () => {
  // At the areas level the larger unnamed square around it takes it in.
  for (const level of ["districts", "hubs", "inner"]) {
    const hub = groupWith(level, "h1");
    assert.equal(hub.place?.name, "PWR", level);
    assert.deepEqual(groupTap(hub, level, layouts), { kind: "list" });
  }
});

test("posts on one spot cannot split: the list, not an endless zoom", () => {
  const pair = groupWith("inner", "p1");
  assert.ok(pair && !pair.place);
  assert.deepEqual(groupTap(pair, "inner", layouts), { kind: "list" });
});

test("a city square flies into the city", () => {
  const country = spotLayout({ level: "country", spots, places: [], overrides: [], scale: SCALE, cities: { reachKm: 150, cities: [{ name: "Wrocław", latitude: 51.1079, longitude: 17.0385, count: 8 }] } });
  assert.deepEqual(groupTap(country.groups[0], "country", layouts), { kind: "city" });
});
