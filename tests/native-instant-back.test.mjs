import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Back on the open post starts its shrink before React renders it closed", () => {
  const back = read("src/features/map/navigation/useMapLayerBack.ts");
  assert.match(back, /post: \(\) => \{\s+postBack\.start\(\);\s+postCover\.value = 0;\s+c\.closeSpotDetail\(\);\s+\}/);
  assert.match(read("src/features/map/view/SpotDetailSheet.tsx"), /useSheetGrow\(\{ closing, onClosed, backLead: postBack \}\)/);
  const grow = read("src/ui/overlays/useSheetGrow.ts");
  assert.match(grow, /if \(latest\.current\.closing \|\| backStarted\.current !== null\) return;\s+markGoingBack\(\);\s+backStarted\.current = goBack\(\);/);
  assert.match(grow, /let ms = backStarted\.current;\s+if \(ms === null\) \{/, "a shrink Back already started is not started again");
  assert.match(grow, /backStarted\.current = null;\s+closed\.current = false;/, "a post opened again can go back again");
});

test("a back lead runs once and only for the screen that handed it in", () => {
  const lead = read("src/ui/motion/backLead.ts");
  assert.match(lead, /const run = current;\s+current = null;\s+run\?\.\(\);/);
  assert.match(lead, /if \(current === start\) current = null;/);
});
