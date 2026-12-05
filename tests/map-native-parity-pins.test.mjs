import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { compassPlace, mapControlBoxes } = await import("../src/features/map/view/mapControls.ts");
const { hubLabelFaded } = await import("../src/features/map/view/overlayHits.ts");
const { mapIsLight, offlineMapStyle } = await import("../src/features/map/mapStyleFallback.ts");
const { mapLabelLook } = await import("../src/features/map/view/mapLabelLook.ts");
const { timeTextSize, SPOT_PIN_SCALE } = await import("../src/features/map/spotPinFeatures.ts");
const { countTextSize } = await import("../src/features/map/view/levelFeatures.ts");
const { spotPinFace } = await import("../src/features/map/spotPin.ts");
const { mapColors } = await import("../src/ui/tokens/webTokens.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const size = { width: 390, height: 800 };
const camera = { center: [17.06, 51.1], zoom: 12, bearing: 0 };

test("the compass joins the top row on a short screen, as the web does in landscape", () => {
  assert.deepEqual(compassPlace(800, 64), { top: 74, right: 10 });
  const short = compassPlace(390, 64);
  assert.ok(short.right >= 10 + 96 + 8);
  assert.ok(short.top < 64);
});

test("a place name fades under a floating control or with its square off the map", () => {
  const controls = mapControlBoxes({ size, topInset: 24, compass: compassPlace(800, 64), sheetTop: 560, locate: true, add: false });
  const group = (longitude, latitude) => ({ id: "g", latitude, longitude, place: { name: "Wrocław", mergedCities: 4 } });
  assert.equal(hubLabelFaded(group(17.06, 51.1), camera, size, controls), false);
  // The square right under the locate button, at the right edge over the cards.
  const locate = controls[controls.length - 1];
  const nearLocate = { ...camera, center: [17.06 - 0.15, 51.1 - 0.033] };
  assert.ok(locate.top < 560);
  assert.equal(hubLabelFaded(group(17.06, 51.1), nearLocate, size, controls), true);
  const offMap = { ...camera, center: [17.06 - 0.6, 51.1] };
  assert.equal(hubLabelFaded(group(17.06, 51.1), offMap, size, controls), true);
});

test("labels and pins take the map's tone, not the app theme", () => {
  assert.equal(mapIsLight("https://tiles/liberty.json", { dark: false }, "oled"), true);
  assert.equal(mapIsLight("https://tiles/dark.json", { dark: true }, "light"), false);
  assert.equal(mapIsLight(offlineMapStyle("light"), { dark: true }, "light"), true);
  assert.deepEqual(mapLabelLook(true), { surface: mapColors.mapLabelLight, text: mapColors.onMapLabelLight, line: mapColors.mapLabelLineLight });
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /<Images images=\{lightMap \? SPOT_PIN_SPRITES_LIGHT : SPOT_PIN_SPRITES\} \/>/);
  const sprites = read("src/features/map/view/spotPinSprites.ts");
  assert.match(sprites, /"spot-pin-post-initial-50": require\("\.\.\/\.\.\/\.\.\/\.\.\/assets\/map-pins\/light\/spot-pin-post-initial-50\.png"\)/);
  assert.match(read("scripts/generate-map-pin-sprites.mjs"), /light: \{ disk: "#ffffff", track: "#000", trackOpacity: 0\.2 \}/);
});

test("a meetup on another day reads like the web and shrinks to fit the face", () => {
  const now = new Date(2026, 10, 23, 12, 0).getTime();
  const meetup = { authorName: "Ola", createdAt: new Date(now).toISOString(), isMeetup: true, meetupAt: new Date(2026, 11, 4, 19, 0).toISOString() };
  assert.equal(spotPinFace(meetup, now, "pl").label, "4 gru");
  assert.equal(timeTextSize("12:30"), 11.5 * SPOT_PIN_SCALE);
  assert.ok(timeTextSize("21 Nov") < 11.5 * SPOT_PIN_SCALE);
});

test("a square steps its count down for four characters", () => {
  assert.ok(countTextSize("999+") < countTextSize("999"));
  assert.ok(countTextSize("999") < countTextSize("99"));
});
