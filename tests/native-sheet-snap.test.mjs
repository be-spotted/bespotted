import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { restsAt } = await import("../src/features/map/feed/useCardRowMemory.ts");
const { mapView } = await import("../src/features/map/view/mapViewStore.ts");

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const camera = { center: [17.06, 51.11], zoom: 15, bearing: 0, pitch: 0 };
const bounds = [17.05, 51.1, 17.07, 51.12];

// H11: a sheet drag had a long frame at every snap.
test("the row puts its camera back only when the map stands elsewhere or still moves", () => {
  mapView.reset();
  assert.equal(restsAt(camera), false);
  mapView.settled({ ...camera, bounds }, false);
  assert.equal(restsAt({ ...camera, center: [...camera.center] }), true);
  assert.equal(restsAt({ ...camera, zoom: 14 }), false);
  assert.equal(restsAt({ ...camera, center: [17.061, 51.11] }), false);
  assert.equal(restsAt({ ...camera, bearing: 20 }), false);
  assert.equal(restsAt({ ...camera, pitch: 10 }), false);
  mapView.moveStarted(false);
  assert.equal(restsAt(camera), false);
  mapView.reset();
});

test("the map under the list keeps its map state, so a snap changes nothing on it", () => {
  const view = source("src/features/map/view/MapScreenView.tsx");
  assert.match(view, /feedSheetLevel: "peek",\s+feedSheetHeight: ctx\.feedStops\.peek,/);
  assert.match(view, /overrides: mapState\(ctx\)/);
  assert.match(view, /<MapLayer ctx=\{laterMapCtx\} \/>/);
  assert.match(view, /collapsable=\{false\}\s+importantForAccessibility=\{ctx\.feedSheetLevel === "peek" && !postOpen \? "auto" : "no-hide-descendants"\}/);
});

test("the fade and the Mapa pill stay mounted through a snap and take no touch in the map state", () => {
  const section = source("src/features/map/view/FeedSection.tsx");
  assert.doesNotMatch(section, /\{!mapState \? \(\s*<Pressable/);
  assert.match(section, /pointerEvents=\{mapState \? "none" : "box-none"\}\s+importantForAccessibility=\{mapState \? "no-hide-descendants" : "auto"\}/);
});
