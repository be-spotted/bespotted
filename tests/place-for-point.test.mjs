import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { groupSpotsByPlace, placeForPoint } = await import("../src/features/map/placeHubs.ts");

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
const point = (latitude, longitude) => ({ latitude, longitude });

test("a point near a tile place joins it", () => {
  assert.equal(placeForPoint(point(50.3226, 19.2041), [park, cafe])?.name, "Park Hallera");
});

test("a point far from every place joins nothing", () => {
  assert.equal(placeForPoint(point(50.34, 19.25), [park, cafe]), null);
  assert.equal(placeForPoint(point(50.3226, 19.2041), []), null);
});

test("a custom place whose radius holds the point wins over a closer tile place", () => {
  const mall = override({ id: "m1", name: "Galeria", latitude: 50.3225, longitude: 19.2063, radiusMeters: 150 });
  assert.equal(placeForPoint(point(50.3225, 19.2056), [cafe], [mall])?.name, "Galeria");
});

test("a custom place counts without any tile places loaded", () => {
  const mall = override({ id: "m1", name: "Galeria", radiusMeters: 150 });
  assert.equal(placeForPoint(point(50.3226, 19.2041), [], [mall])?.name, "Galeria");
});

test("hidden and renamed tile places follow the admin", () => {
  const hidden = override({ kind: "hidden", sourceName: "Park Hallera" });
  const rename = override({ id: "r1", kind: "rename", name: "Hallerówka", sourceName: "Park Hallera" });
  assert.equal(placeForPoint(point(50.3226, 19.2041), [park], [hidden]), null);
  assert.equal(placeForPoint(point(50.3226, 19.2041), [park], [rename])?.name, "Hallerówka");
});

test("the place matches the hub the map builds for posts there", () => {
  const between = point(50.3225, 19.2049);
  const { hubs } = groupSpotsByPlace(
    [{ id: "a", ...between }, { id: "b", latitude: 50.3225, longitude: 19.205 }],
    [park, cafe],
    14.5,
  );
  assert.equal(hubs[0].place.id, placeForPoint(between, [park, cafe])?.id);
});
