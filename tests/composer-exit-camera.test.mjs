import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (relative) => readFileSync(new URL(`../${relative}`, import.meta.url), "utf8");

// Opening the composer eases the map in on the new pin; discarding it eases
// back to the camera it opened from, and the card row must not move it again.
test("discarding a new post eases the map back to where the composer opened", () => {
  const controller = read("webapp/src/features/map/controller/useComposerController.ts");
  assert.match(controller, /cameraBefore\.current = \{ center: current\.center, zoom: current\.zoom, duration: target\.duration \}/);
  assert.match(controller, /resetComposerDraft: \(\) => \{[\s\S]*?c\.choseMapPlace\(\);\s*mapRef\.current\?\.flyTo\(before\);/);
  assert.match(controller, /if \(!c\.composer\) cameraBefore\.current = null;/);
  const flow = read("src/features/map/composer/useComposerFlow.ts");
  assert.match(flow, /const discardComposer = useCallback\(\(\) => \{[\s\S]*?resetComposerDraft\(\);/);
});
