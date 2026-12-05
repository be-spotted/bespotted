import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { mapView, FEED_AREA_DELAY_MS } = await import("../src/features/map/view/mapViewStore.ts");
const { planSpotFocus, FOCUS_ZOOM } = await import("../src/features/map/spotFocusPlan.ts");
const { startCameraArea } = await import("../src/features/map/startCamera.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rest = (zoom = 14, center = [17.03, 51.11]) => ({
  center,
  zoom,
  bearing: 0,
  pitch: 0,
  bounds: [center[0] - 0.02, center[1] - 0.02, center[0] + 0.02, center[1] + 0.02],
});
const listen = () => {
  const events = [];
  const stop = mapView.subscribe((event) => events.push(event));
  return { events, stop };
};

test("the feed follows a move the person made, once the map rests", async () => {
  mapView.reset();
  const { events, stop } = listen();
  mapView.moveStarted(true);
  mapView.settled(rest(), true);
  assert.deepEqual(events, ["preview"]);
  await wait(FEED_AREA_DELAY_MS + 30);
  assert.deepEqual(events, ["preview", "show"]);
  const area = mapView.getVisibleArea();
  assert.deepEqual(area.center, [17.03, 51.11]);
  assert.ok(area.radiusKm > 1 && area.radiusKm < 3);
  stop();
});

test("a pan within the delay joins the next rest; a code move is not followed", async () => {
  mapView.reset();
  const { events, stop } = listen();
  mapView.settled(rest(), true);
  mapView.moveStarted(true);
  await wait(FEED_AREA_DELAY_MS + 30);
  assert.deepEqual(events, ["preview"]);
  mapView.settled(rest(), false);
  await wait(FEED_AREA_DELAY_MS + 30);
  assert.deepEqual(events, ["preview"]);
  mapView.followNextMove();
  mapView.settled(rest(), false);
  await wait(FEED_AREA_DELAY_MS + 30);
  assert.deepEqual(events, ["preview", "preview", "show"]);
  stop();
});

test("nothing follows while placing, nor at the country level", async () => {
  mapView.reset();
  const { events, stop } = listen();
  mapView.setHeld(true);
  mapView.settled(rest(), true);
  mapView.setHeld(false);
  mapView.settled(rest(7), true);
  await wait(FEED_AREA_DELAY_MS + 30);
  assert.deepEqual(events, []);
  assert.equal(mapView.getCamera().zoom, 7);
  stop();
});

test("a focused card's pin stands alone, a neighbour pans and a far pin flies", () => {
  const options = { topInset: 64, bottomInset: 300, reducedMotion: false };
  const near = planSpotFocus({ center: [17.03, 51.11], zoom: 16.5 }, { longitude: 17.031, latitude: 51.11 }, options, 390);
  assert.equal(near.move.kind, "ease");
  assert.ok(near.move.duration >= 260 && near.move.duration <= 350);
  assert.equal(near.zoom, 16.5);
  const zoomedOut = planSpotFocus({ center: [17.03, 51.11], zoom: 13 }, { longitude: 17.031, latitude: 51.11 }, options, 390);
  assert.equal(zoomedOut.zoom, FOCUS_ZOOM);
  assert.equal(zoomedOut.move.kind, "fly");
  const far = planSpotFocus({ center: [17.03, 51.11], zoom: 16.5 }, { longitude: 19.94, latitude: 50.06 }, options, 390);
  assert.equal(far.move.kind, "fly");
  const reduced = planSpotFocus({ center: [17.03, 51.11], zoom: 16.5 }, { longitude: 17.031, latitude: 51.11 }, { ...options, reducedMotion: true }, 390);
  assert.equal(reduced.move.kind, "jump");
  assert.equal(planSpotFocus(null, { longitude: 17, latitude: 51 }, options, 390).move.kind, "jump");
});

test("the start area covers the screen at the start camera", () => {
  const area = startCameraArea({ center: [17.03, 51.11], zoom: 13.5 }, { width: 390, height: 844 });
  assert.deepEqual(area.center, [17.03, 51.11]);
  assert.ok(area.radiusKm > 1.5 && area.radiusKm < 2.2);
});

test("the app's map, feed and start camera are wired the web way", () => {
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /return start && mapStyle \? <MapLayerView key=\{mapStyleKey\} ctx=\{ctx\} mapStyle=\{mapStyle\} start=\{start\} \/> : null;/);
  assert.match(layer, /initialViewState=\{\{ center: start\.center, zoom: start\.zoom, bearing: start\.bearing \}\}/);
  assert.match(layer, /mapView\.moveStarted\(event\.nativeEvent\.userInteraction\)/);
  assert.match(layer, /mapView\.settled\(/);
  assert.match(layer, /mapView\.setHeld\(ctx\.placing \|\| ctx\.composer\)/);
  assert.match(layer, /mapView\.followNextMove\(\)/);
  const feed = read("src/features/map/feed/useSpotFeed.ts");
  assert.match(feed, /getVisibleArea: mapView\.getVisibleArea/);
  assert.match(feed, /feedArea: area\.feedArea/);
  assert.match(feed, /enabled: area\.startApplied && \(placeList \|\| locationReady\)/);
  assert.match(feed, /position: placeList \? null : feedPosition/);
  assert.match(read("src/features/map/feed/useMapFeedArea.ts"), /if \(startArea === undefined\) return;\s*if \(startArea\) setFeedArea\(startArea\);\s*setStartApplied\(true\);/);
  assert.match(feed, /clearFeedArea: area\.clearFeedArea/);
  assert.doesNotMatch(feed, /NO_VISIBLE_AREA|NO_FEED_AREA/);
  const store = read("src/features/map/view/startCameraStore.ts");
  assert.match(store, /bespotted\.map\.camera\.v1/);
  assert.match(store, /readAccess\(false\)/);
  assert.match(read("webapp/src/features/map/startCameraStore.ts"), /startCameraArea\(start,/);
});
