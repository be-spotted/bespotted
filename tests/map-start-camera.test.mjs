import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  DEFAULT_START,
  START_CITY_ZOOM,
  decideFromPosition,
  nearLaunchCity,
  openingCamera,
  parseStoredCamera,
  parseStoredPoint,
  storedCameraText,
  storedPointText,
} = await import("../src/features/map/startCamera.ts");

const WROCLAW = { latitude: 51.1079, longitude: 17.0385, count: 12 };
const KRAKOW = { latitude: 50.0647, longitude: 19.945, count: 3 };
const GDANSK = { latitude: 54.352, longitude: 18.6466, count: 0 };
const cities = [WROCLAW, KRAKOW, GDANSK];
const krakowCamera = { center: [19.94, 50.06], zoom: 12.5 };

test("a post link always wins, over a stored camera too", () => {
  const start = openingCamera({ deepLink: true, lastCamera: krakowCamera, lastFix: [17.03, 51.12] });
  assert.equal(start.source, "deep-link");
  assert.equal(start.decide, false);
});

test("a returning visitor opens at the stored camera at once", () => {
  const start = openingCamera({ deepLink: false, lastCamera: krakowCamera, lastFix: null });
  assert.deepEqual(start, { source: "last-camera", ...krakowCamera, decide: false });
  // The last fix near the camera changes nothing.
  assert.equal(openingCamera({ deepLink: false, lastCamera: krakowCamera, lastFix: [19.9, 50.1] }).source, "last-camera");
});

test("a last fix far from the stored camera wins, still at once", () => {
  const start = openingCamera({ deepLink: false, lastCamera: krakowCamera, lastFix: [17.03, 51.12] });
  assert.deepEqual(start, { source: "last-fix", center: [17.03, 51.12], zoom: DEFAULT_START.zoom, decide: false });
});

test("only a first visit decides from a position", () => {
  const start = openingCamera({ deepLink: false, lastCamera: null, lastFix: [17.03, 51.12] });
  assert.equal(start.decide, true);
  assert.deepEqual([start.center, start.zoom], [DEFAULT_START.center, DEFAULT_START.zoom]);
});

test("a position near the launch city opens without the counts", () => {
  assert.equal(nearLaunchCity([17.2, 51.3]), true);
  assert.equal(nearLaunchCity([19.94, 50.06]), false);
});

test("a first visit far away: the person's surroundings near posts, else the nearest city with posts", () => {
  assert.deepEqual(decideFromPosition([19.9, 50.1], cities), { source: "position", center: [19.9, 50.1], zoom: DEFAULT_START.zoom });
  // Rzeszów: Kraków, about 150 km, is the nearest city with posts.
  assert.deepEqual(decideFromPosition([21.99, 50.04], cities), {
    source: "nearest-city",
    center: [19.945, 50.0647],
    zoom: START_CITY_ZOOM,
  });
  // Near Gdańsk, whose count is zero.
  assert.equal(decideFromPosition([18.6, 54.35], cities).source, "nearest-city");
  // No counts, or no city with posts: the person's surroundings.
  assert.equal(decideFromPosition([21.99, 50.04], null).source, "position");
  assert.equal(decideFromPosition([21.99, 50.04], []).source, "position");
});

test("stored values keep only rounded points and reject anything else", () => {
  const text = storedCameraText({ center: [17.123456, 51.987654], zoom: 13.4567 });
  assert.deepEqual(JSON.parse(text), { center: [17.123, 51.988], zoom: 13.5 });
  assert.deepEqual(parseStoredCamera(text), { center: [17.123, 51.988], zoom: 13.5 });
  assert.deepEqual(parseStoredPoint(storedPointText([17.123456, 51.987654])), [17.123, 51.988]);
  for (const raw of [null, "", "{", "[]", '{"center":[1],"zoom":3}', '{"center":[500,1],"zoom":3}', '{"center":[1,2]}']) {
    assert.equal(parseStoredCamera(raw), null, raw);
  }
  for (const raw of [null, "", "{}", "[1]", "[200,1]"]) assert.equal(parseStoredPoint(raw), null, raw);
});
