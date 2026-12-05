import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a flight the app makes regroups the pins once where it lands", () => {
  assert.match(read("src/features/map/mapLevels.ts"), /export const REGROUP_ON_LANDING = true;/);
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /if \(!settled && REGROUP_ON_LANDING && !mapView\.isUserMoving\(\)\) return;/);
});

test("the tapped feed name and its line show a frame before the feed renders", () => {
  const switcher = read("src/features/map/view/FeedSwitcher.tsx");
  assert.match(switcher, /setTap\(\{ chip: chipId, from: active \}\);\s+requestAnimationFrame\(\(\) => onSelect\(chipId\)\);/);
  assert.match(switcher, /if \(tap && tap\.from !== active\) setTap\(null\);/);
});
