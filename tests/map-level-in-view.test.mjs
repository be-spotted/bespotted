import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { levelForZoom } = await import("../src/features/map/mapLevels.ts");
const { spotLayout } = await import("../src/features/map/spotLayout.ts");
const { marksInView, postsInView, shownLevel } = await import("../src/features/map/levelInView.ts");

// A phone: Poland fits at 4.68, one city fills the shorter side at 9.32.
const VIEW = { width: 390, height: 844 };
const SCALE = { minZoom: 4.68, cityZoom: 9.32 };
const CITY = { name: "Wrocław", latitude: 51.1079, longitude: 17.0385 };

// Posts spread over the city and its outskirts, the same on every run.
let seed = 7;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const spots = Array.from({ length: 160 }, (_, index) => {
  const far = index % 5 === 0 ? 0.12 : 0.03;
  return {
    id: `s${String(index).padStart(3, "0")}`,
    latitude: CITY.latitude + (random() - 0.5) * far,
    longitude: CITY.longitude + (random() - 0.5) * far * 1.6,
  };
});
const country = { reachKm: 150, cities: [{ ...CITY, count: spots.length }] };

const mercatorY = (latitude) => Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360));
const latitudeOf = (y) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;
const boxAt = ([longitude, latitude], zoom) => {
  const world = 512 * 2 ** zoom;
  const halfLongitude = (VIEW.width / 2 / world) * 360;
  const halfY = (VIEW.height / 2 / world) * 2 * Math.PI;
  const y = mercatorY(latitude);
  return { west: longitude - halfLongitude, east: longitude + halfLongitude, south: latitudeOf(y - halfY), north: latitudeOf(y + halfY) };
};

const layoutsFor = (loaded) =>
  new Map(
    ["country", "areas", "districts", "hubs", "inner", "spots"].map((level) => [
      level,
      spotLayout({ level, spots: loaded, places: [], overrides: [], scale: SCALE, cities: country }),
    ]),
  );
const loadedLayouts = layoutsFor(spots);
const emptyLayouts = layoutsFor([]);

// Zooms from Poland to the street and back over one point. The city's posts
// load only once the map has left the country level by `arrivesAt`.
function sweep(center, { arrivesAt, gate }) {
  const zooms = [];
  for (let zoom = 4.7; zoom <= 18; zoom += 0.05) zooms.push(zoom);
  const path = [...zooms, ...[...zooms].reverse()];
  let nominal = null;
  let shown = null;
  const empty = [];
  let arrived = false;
  for (const zoom of path) {
    if (zoom >= arrivesAt) arrived = true;
    const layouts = arrived ? loadedLayouts : emptyLayouts;
    const spotsNow = arrived ? spots : [];
    const box = boxAt(center, zoom);
    nominal = levelForZoom(zoom, nominal);
    const known = postsInView(spotsNow, layouts.get("country"), box);
    const hasMarks = (level) => marksInView(layouts.get(level), box);
    shown = gate ? shownLevel(nominal, shown, known, hasMarks) : nominal;
    if (known && !hasMarks(shown)) empty.push(`${zoom.toFixed(2)} ${nominal}->${shown}`);
  }
  return empty;
}

// Points around the city: its centre, its edges and between posts.
const centers = [];
for (let dx = -0.06; dx <= 0.06; dx += 0.015) {
  for (let dy = -0.04; dy <= 0.04; dy += 0.01) centers.push([CITY.longitude + dx, CITY.latitude + dy]);
}

test("without the rule the map goes empty over posts: the sweep sees the bug", () => {
  const empties = centers.flatMap((center) => sweep(center, { arrivesAt: 10.6, gate: false }));
  assert.ok(empties.length > 0);
  assert.ok(empties.some((entry) => entry.includes("areas")), empties.slice(0, 5).join(" | "));
});

test("at no zoom, in or out, is the map empty where posts are, with posts arriving late", () => {
  for (const arrivesAt of [4.7, 10.6, 12.9]) {
    for (const center of centers) {
      assert.deepEqual(sweep(center, { arrivesAt, gate: true }), [], `${center} arriving at ${arrivesAt}`);
    }
  }
});

test("a city's square stays until its posts are in, then the zoom's level shows", () => {
  const box = boxAt([CITY.longitude, CITY.latitude], 10.4);
  const hasMarksEmpty = (level) => marksInView(emptyLayouts.get(level), box);
  assert.equal(shownLevel("areas", "country", postsInView([], emptyLayouts.get("country"), box), hasMarksEmpty), "country");
  const hasMarks = (level) => marksInView(loadedLayouts.get(level), box);
  assert.equal(shownLevel("areas", "country", postsInView(spots, loadedLayouts.get("country"), box), hasMarks), "areas");
});

test("nothing known on screen: the zoom's level, never another", () => {
  const box = boxAt([18.5, 50.5], 13);
  assert.equal(shownLevel("districts", "areas", postsInView(spots, loadedLayouts.get("country"), box), () => false), "districts");
});
