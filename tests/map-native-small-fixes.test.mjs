import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { pinDepths } = await import("../src/features/map/view/pinDepth.ts");
const { composerSheet } = await import("../src/features/map/slots/composerSheetHeight.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const camera = { center: [17.06, 51.1], zoom: 16, bearing: 0 };
const size = { width: 390, height: 700 };
const pin = (id, latitude, longitude, picture = true) => ({
  id,
  latitude,
  longitude,
  pinPictureUrl: picture ? `/uploads/${id}.pin.jpg?expires=1` : null,
});

test("overlapping pins go to deeper layer stacks, never to their letter", () => {
  // 0.0002 degrees of latitude is about 22 m, under one pin across at zoom 16.
  const none = new Set();
  const pins = [pin("north", 51.1002, 17.06), pin("south", 51.1, 17.06), pin("far", 51.105, 17.07)];
  assert.deepEqual(pinDepths(pins, undefined, none, camera, size), { behind: [["north"], []], letters: [] });
  const stack = [pin("a", 51.1004, 17.06), pin("b", 51.1002, 17.06), pin("c", 51.1, 17.06)];
  assert.deepEqual(pinDepths(stack, undefined, none, camera, size), { behind: [["b"], ["a"]], letters: [] });
  const deep = [pin("z", 51.1006, 17.06), ...stack];
  assert.deepEqual(pinDepths(deep, undefined, none, camera, size), { behind: [["b"], ["a", "z"]], letters: ["z"] });
  const spread = new Map([["north", [80, 0]]]);
  assert.deepEqual(pinDepths(pins, spread, none, camera, size).behind, [[], []]);
  assert.deepEqual(pinDepths(pins, undefined, new Set(["south"]), camera, size).behind, [[], []]);
});

test("the new pin is centred above the composer sheet at the height it has now", () => {
  composerSheet.set(225);
  assert.equal(composerSheet.height(), 225);
  composerSheet.set(null);
  assert.equal(composerSheet.height(), null);
  const slot = read("src/features/map/slots/ComposerSlotState.ts");
  assert.match(slot, /composerLevel === "peek" \? stops\.peek : stops\.expanded/);
  assert.match(slot, /composerSheet\.set\(dockedHeight\)/);
  for (const path of [
    "src/features/map/spotDetail/useMapPress.ts",
    "src/features/map/view/useLocateCamera.ts",
    "src/features/map/slots/ComposerSlotPlacing.ts",
  ]) {
    assert.match(read(path), /composerSheet\.height\(\) \?\? composerSheetStops\(/, path);
  }
  assert.match(read("src/features/map/view/SpotMarkerLayers.tsx"), /pinFilter\(level, \.\.\.stack, HAS_PICTURE\)/);
});
