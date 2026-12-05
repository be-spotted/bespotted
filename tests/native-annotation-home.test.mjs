import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Found on a POCO on 2026-11-30: the view behind the composer's pin lay in the
// map's corner as a second pin, because the map was never laid out again after
// MapLibre made its off-screen container.
test("the map is laid out again when a view annotation appears", () => {
  const home = read("src/features/map/view/useAnnotationHome.ts");
  assert.match(home, /if \(shown\) setNudge\(\(current\) => current \^ 1\);/);
  assert.match(home, /return \{ bottom: -nudge \};/);
  const section = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(section, /useAnnotationHome\(placing \|\| !!ctx\.searchedPlace\)/);
  assert.match(section, /style=\{\[StyleSheet\.absoluteFill, annotationHome, /);
});
