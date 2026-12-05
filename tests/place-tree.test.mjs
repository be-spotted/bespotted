import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { METERS_PER_DEGREE_LATITUDE } = await import("../src/features/map/placeHubs.ts");
const { childHubs, containingHub, parentPlace, placeTree } = await import("../src/features/map/placeTree.ts");

const CENTER = { latitude: 51.1083, longitude: 17.0605 };
const north = (meters) => CENTER.latitude + meters / METERS_PER_DEGREE_LATITUDE;
const circle = (id, radiusMeters, offsetNorth = 0) => ({
  id,
  latitude: north(offsetNorth),
  longitude: CENTER.longitude,
  radiusMeters,
});
const point = (id, offsetNorth) => ({ id, latitude: north(offsetNorth), longitude: CENTER.longitude });
const hub = (place, kind = "custom") => ({ ...place, kind, name: place.id, sourceName: null });

const campus = circle("campus", 520);
const building = circle("building", 60, 200);
const room = circle("room", 20, 220);

test("a place hangs under the smallest circle that holds it whole", () => {
  const circles = [campus, building, room];
  assert.equal(parentPlace(room, circles)?.id, "building");
  assert.equal(parentPlace(building, circles)?.id, "campus");
  assert.equal(parentPlace(campus, circles), null);
  assert.equal(parentPlace(circle("outside", 60, 600), circles), null);
});

test("a point counts as inside when the point itself is", () => {
  const circles = [campus, building];
  assert.equal(parentPlace(point("cafe", 205), circles)?.id, "building");
  assert.equal(parentPlace(point("edge", 515), circles)?.id, "campus");
  assert.equal(parentPlace(point("beyond", 525), circles), null);
  // A point is never anyone's parent.
  assert.equal(parentPlace(circle("tiny", 30, 205), [point("cafe", 205)]), null);
});

test("circles may poke out by 10 m", () => {
  const outer = circle("outer", 100);
  assert.equal(parentPlace(circle("edge", 50, 58), [outer])?.id, "outer");
  assert.equal(parentPlace(circle("over", 50, 62), [outer]), null);
});

test("ties go by id and two near-equal circles are never each other's parent", () => {
  const a = circle("a", 100);
  const b = circle("b", 105);
  assert.equal(parentPlace(a, [a, b])?.id, "b");
  assert.equal(parentPlace(b, [a, b]), null);
  const twinA = circle("twin-a", 100);
  const twinB = circle("twin-b", 100);
  assert.equal(parentPlace(twinB, [twinA, twinB])?.id, "twin-a");
  assert.equal(parentPlace(twinA, [twinA, twinB]), null);
  const tree = placeTree([twinA, twinB, a, b]);
  for (const place of [twinA, twinB, a, b]) {
    const chain = tree.chainOf(place);
    assert.equal(new Set(chain.map((item) => item.id)).size, chain.length);
  }
});

test("deeper nesting walks up to the outermost circle", () => {
  const tree = placeTree([room, campus, building]);
  assert.deepEqual(tree.chainOf(room).map((item) => item.id), ["room", "building", "campus"]);
  assert.deepEqual(tree.chainOf(point("desk", 221)).map((item) => item.id), ["desk", "room", "building", "campus"]);
  assert.equal(tree.hasChildCircles(campus), true);
  assert.equal(tree.hasChildCircles(building), true);
  assert.equal(tree.hasChildCircles(room), false);
});

test("only circles make a parent split, a point inside does not", () => {
  const tree = placeTree([building]);
  assert.equal(tree.parentOf(point("cafe", 205))?.id, "building");
  assert.equal(tree.hasChildCircles(building), false);
});

test("admin overrides: parent and children of a custom circle", () => {
  const hubs = [hub(campus), hub(building), hub(room), hub(circle("rename", 0, 200), "rename")];
  assert.equal(containingHub(hub(room), hubs)?.id, "building");
  assert.equal(containingHub(hub(campus), hubs), null);
  assert.equal(containingHub(hubs[3], hubs), null);
  assert.deepEqual(childHubs(hub(campus), hubs).map((item) => item.id), ["building"]);
  assert.deepEqual(childHubs(hub(building), hubs).map((item) => item.id), ["room"]);
  assert.deepEqual(childHubs(hub(room), hubs), []);
  // A draft moved away from its saved copy loses its children.
  assert.deepEqual(childHubs(hub(circle("building", 60, 900)), hubs), []);
  // A new draft around a saved circle takes it as a child, not its grandchild.
  assert.deepEqual(childHubs(hub(circle("draft", 100, 210)), hubs).map((item) => item.id), ["building"]);
});
