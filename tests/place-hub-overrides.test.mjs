import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { applyPlaceHubOverrides, groupSpotsByPlace } = await import("../src/features/map/placeHubs.ts");

const spot = (id, latitude, longitude) => ({ id, latitude, longitude });
const park = { id: "park", name: "Park Hallera", green: true, latitude: 50.3225, longitude: 19.204 };
const cafe = { id: "cafe", name: "Kawiarnia", green: false, latitude: 50.3225, longitude: 19.2056 };
const override = (fields) => ({
  id: "o1",
  kind: "custom",
  name: null,
  sourceName: null,
  latitude: park.latitude,
  longitude: park.longitude,
  radiusMeters: null,
  ...fields,
});
const nearPark = [spot("a", 50.3226, 19.2041), spot("b", 50.3223, 19.2038)];

test("a hidden tile place forms no hub", () => {
  const hidden = override({ kind: "hidden", sourceName: "park hallera" });
  assert.equal(groupSpotsByPlace(nearPark, [park], 15, [hidden]).hubs.length, 0);
});

test("a hide far from the place leaves it alone", () => {
  const elsewhere = override({ kind: "hidden", sourceName: "Park Hallera", latitude: 50.33 });
  assert.equal(groupSpotsByPlace(nearPark, [park], 15, [elsewhere]).hubs.length, 1);
});

test("a rename replaces the name and keeps the tile name", () => {
  const rename = override({ id: "r1", kind: "rename", name: "Hallerówka", sourceName: "Park Hallera" });
  const { hubs } = groupSpotsByPlace(nearPark, [park], 15, [rename]);
  assert.equal(hubs.length, 1);
  assert.equal(hubs[0].place.name, "Hallerówka");
  assert.equal(hubs[0].place.sourceName, "Park Hallera");
  assert.equal(hubs[0].place.overrideId, "r1");
  assert.equal(hubs[0].id, "place:park");
});

test("a rename made in one language matches the place in another", () => {
  const english = { ...park, name: "Haller Park", aliases: ["Park Hallera", "Haller Park"] };
  const rename = override({ kind: "rename", name: "Hallerówka", sourceName: "Park Hallera" });
  const [place] = applyPlaceHubOverrides([english], [rename]);
  assert.equal(place.name, "Hallerówka");
});

test("a custom place gathers the spots inside its own radius", () => {
  const mall = override({
    id: "mall",
    name: "Pasaż",
    latitude: 50.31,
    longitude: 19.19,
    radiusMeters: 300,
  });
  const spots = [spot("a", 50.3115, 19.19), spot("b", 50.3085, 19.1905), spot("out", 50.32, 19.19)];
  const { hubs, hubbedSpotIds } = groupSpotsByPlace(spots, [], 14.5, [mall]);
  assert.equal(hubs.length, 1);
  assert.equal(hubs[0].id, "place:custom:mall");
  assert.equal(hubs[0].place.name, "Pasaż");
  assert.equal(hubs[0].place.overrideId, "mall");
  assert.deepEqual([...hubbedSpotIds].sort(), ["a", "b"]);
});

test("a custom place wins over a closer tile place", () => {
  const campus = override({ id: "campus", name: "Kampus", latitude: 50.3225, longitude: 19.2048, radiusMeters: 200 });
  const atCafe = [spot("a", 50.3225, 19.2055), spot("b", 50.32255, 19.2056)];
  const { hubs } = groupSpotsByPlace(atCafe, [park, cafe], 15, [campus]);
  assert.equal(hubs.length, 1);
  assert.equal(hubs[0].place.name, "Kampus");
});

test("a custom place reaches beyond the on-screen limit of tile places", () => {
  const campus = override({ id: "campus", name: "Kampus", radiusMeters: 500 });
  const spots = [spot("a", 50.3237, 19.204), spot("b", 50.3238, 19.204)];
  assert.equal(groupSpotsByPlace(spots, [park], 15.9).hubs.length, 0);
  assert.equal(groupSpotsByPlace(spots, [], 15.9, [campus]).hubs.length, 1);
});

test("a custom place gathers at whatever reference zoom its level measures at", () => {
  const mall = override({ name: "Pasaż", radiusMeters: 300 });
  assert.equal(groupSpotsByPlace(nearPark, [], 10.4, [mall]).hubs.length, 1);
  assert.equal(groupSpotsByPlace(nearPark, [], 14, [mall]).hubs.length, 1);
});

test("a custom place still needs two spots", () => {
  const mall = override({ name: "Pasaż", radiusMeters: 300 });
  assert.equal(groupSpotsByPlace([nearPark[0]], [], 15, [mall]).hubs.length, 0);
});

test("without overrides the tile places are returned as they are", () => {
  const places = [park, cafe];
  assert.equal(applyPlaceHubOverrides(places, []), places);
});
