import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { groupSpotsByPlace } = await import("../src/features/map/placeHubs.ts");

const spot = (id, latitude, longitude) => ({ id, latitude, longitude });
const park = { id: "park", name: "Park Hallera", green: true, latitude: 50.3225, longitude: 19.204 };
const cafe = { id: "cafe", name: "Kawiarnia", green: false, latitude: 50.3225, longitude: 19.2056 };

test("spots near a park gather into a hub named after it", () => {
  const { hubs, hubbedSpotIds } = groupSpotsByPlace(
    [spot("a", 50.3226, 19.2041), spot("b", 50.3223, 19.2038), spot("far", 50.33, 19.22)],
    [park],
    14.5,
  );
  assert.equal(hubs.length, 1);
  assert.equal(hubs[0].place.name, "Park Hallera");
  assert.deepEqual(hubs[0].spots.map((item) => item.id), ["a", "b"]);
  assert.deepEqual([...hubbedSpotIds].sort(), ["a", "b"]);
});

test("a lone spot by a place stays a regular spot", () => {
  const { hubs } = groupSpotsByPlace([spot("a", 50.3226, 19.2041)], [park], 14.5);
  assert.deepEqual(hubs, []);
});

test("a park wins over a slightly closer cafe", () => {
  const between = 19.2049;
  const { hubs } = groupSpotsByPlace(
    [spot("a", 50.3225, between), spot("b", 50.3225, between + 0.0001)],
    [park, cafe],
    15,
  );
  assert.equal(hubs.length, 1);
  assert.equal(hubs[0].place.id, "park");
});

test("hubs too close on screen merge into the larger one", () => {
  const { hubs } = groupSpotsByPlace(
    [
      spot("p1", 50.3225, 19.2039),
      spot("p2", 50.3226, 19.2041),
      spot("p3", 50.3224, 19.204),
      spot("c1", 50.32252, 19.20562),
      spot("c2", 50.32248, 19.20558),
    ],
    [park, cafe],
    14,
  );
  assert.equal(hubs.length, 1);
  assert.equal(hubs[0].place.id, "park");
  assert.equal(hubs[0].spots.length, 5);
});

test("without places nothing is grouped", () => {
  const spots = [spot("a", 50.3226, 19.2041), spot("b", 50.3223, 19.2038)];
  assert.equal(groupSpotsByPlace(spots, [], 14).hubs.length, 0);
});

test("the zoom passed in decides the grouping, not a zoom range", () => {
  const spots = [spot("a", 50.3226, 19.2041), spot("b", 50.3223, 19.2038)];
  assert.equal(groupSpotsByPlace(spots, [park], 13.9).hubs.length, 1);
  assert.equal(groupSpotsByPlace(spots, [park], 16).hubs.length, 1);
});

test("the same place repeated across tiles or as park parts counts once", () => {
  const twin = { ...park, id: "park-2", latitude: 50.32255, longitude: 19.20405 };
  const { hubs } = groupSpotsByPlace(
    [spot("a", 50.3226, 19.2041), spot("b", 50.3223, 19.2038), spot("c", 50.32258, 19.20408)],
    [park, twin],
    15,
  );
  assert.equal(hubs.length, 1);
  assert.equal(hubs[0].spots.length, 3);
});

test("hubs whose name pills would overlap merge, ones far apart do not", () => {
  const nearCafe = { ...cafe, latitude: 50.3225, longitude: 19.2056 };
  const spots = [
    spot("p1", 50.3225, 19.2039),
    spot("p2", 50.3226, 19.2041),
    spot("c1", 50.32252, 19.20562),
    spot("c2", 50.32248, 19.20558),
  ];
  assert.equal(groupSpotsByPlace(spots, [park, nearCafe], 15.5).hubs.length, 1);
  const farCafe = { ...cafe, latitude: 50.3262, longitude: 19.2056 };
  const far = [spot("p1", 50.3225, 19.2039), spot("p2", 50.3226, 19.2041), spot("c1", 50.32622, 19.20562), spot("c2", 50.32618, 19.20558)];
  assert.equal(groupSpotsByPlace(far, [park, farCafe], 15.5).hubs.length, 2);
});

test("close in, a park reaches only about 120px from its marker", () => {
  const spots = [spot("a", 50.3237, 19.204), spot("b", 50.3238, 19.204)];
  assert.equal(groupSpotsByPlace(spots, [park], 14).hubs.length, 1);
  assert.equal(groupSpotsByPlace(spots, [park], 15.9).hubs.length, 0);
});
