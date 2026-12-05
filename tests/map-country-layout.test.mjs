import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { countryGroups, nearestCity } = await import("../src/features/map/countryLayout.ts");
const { spotLayout } = await import("../src/features/map/spotLayout.ts");
const { planGroupTransition, transitionMarkersOf } = await import("../src/features/map/groupTransitionPlan.ts");

const city = (name, latitude, longitude, count) => ({ name, latitude, longitude, count });
const country = {
  reachKm: 150,
  cities: [
    city("Wrocław", 51.1079, 17.0385, 12),
    city("Kraków", 50.0647, 19.945, 4),
    city("Gdańsk", 54.352, 18.6466, 3),
    city("Gdynia", 54.5189, 18.5305, 5),
    city("Opole", 50.6751, 17.9213, 0),
  ],
};
const spot = (id, latitude, longitude) => ({ id, latitude, longitude });
const DESKTOP = { minZoom: 5.85, cityZoom: 10.36 };

test("a post belongs to the nearest city within reach", () => {
  assert.equal(nearestCity(spot("a", 51.11, 17.03), country).name, "Wrocław");
  assert.equal(nearestCity(spot("zakopane", 49.2992, 19.9496), country).name, "Kraków");
  assert.equal(nearestCity(spot("ocean", 0, 0), country), null);
});

test("one square per city with posts, on the city, with the city's count", () => {
  const groups = countryGroups([spot("w1", 51.11, 17.03), spot("k1", 50.06, 19.94)], country, DESKTOP.minZoom);
  const wroclaw = groups.find((group) => group.id === "city:Wrocław");
  assert.deepEqual([wroclaw.place.name, wroclaw.place.latitude, wroclaw.total], ["Wrocław", 51.1079, 12]);
  assert.deepEqual(wroclaw.spots.map((item) => item.id), ["w1"]);
  assert.equal(groups.some((group) => group.place.name === "Opole"), false);
});

test("cities whose squares would touch merge into the one with more posts", () => {
  const groups = countryGroups([spot("g1", 54.35, 18.64)], country, DESKTOP.minZoom);
  const tricity = groups.filter((group) => ["Gdańsk", "Gdynia"].includes(group.place.name));
  assert.equal(tricity.length, 1);
  assert.equal(tricity[0].place.name, "Gdynia");
  assert.equal(tricity[0].total, 8);
  // The square says it took in a neighbour; its name stays the city's.
  assert.equal(tricity[0].place.mergedCities, 1);
  assert.equal(tricity[0].place.id, "city:Gdynia");
  assert.deepEqual(tricity[0].spots.map((item) => item.id), ["g1"]);
  const close = countryGroups([], country, 11);
  assert.equal(close.find((group) => group.place.name === "Gdynia").place.mergedCities, undefined);
  assert.equal(close.filter((group) => ["Gdańsk", "Gdynia"].includes(group.place.name)).length, 2);
});

test("no counts, no squares; a count never shows fewer posts than the map holds", () => {
  assert.deepEqual(countryGroups([spot("w1", 51.11, 17.03)], null, 6), []);
  const stale = { reachKm: 150, cities: [city("Wrocław", 51.1079, 17.0385, 1)] };
  const [group] = countryGroups([spot("w1", 51.11, 17.03), spot("w2", 51.12, 17.04)], stale, 6);
  assert.equal(group.total, 2);
});

test("the country layout has city squares and no pins, and a city splits into its areas", () => {
  const spots = [spot("w1", 51.11, 17.03), spot("w2", 51.1102, 17.0302), spot("w3", 51.2, 17.3)];
  const base = { spots, places: [], overrides: [], scale: DESKTOP };
  const top = spotLayout({ ...base, level: "country", cities: country });
  assert.deepEqual(top.pins, []);
  const wroclaw = top.groups.find((group) => group.id === "city:Wrocław");
  assert.equal(wroclaw.kind, "city");
  assert.equal(wroclaw.total, 12);
  const areas = spotLayout({ ...base, level: "areas" });
  const plan = planGroupTransition(transitionMarkersOf(top), transitionMarkersOf(areas));
  const kinds = plan.motions.map((motion) => `${motion.kind}:${motion.marker.key}`).sort();
  assert.ok(kinds.includes("split:w3"), kinds.join(" "));
});
