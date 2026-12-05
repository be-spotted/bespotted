import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// G04 (device test 2): a place's panel opened, then about 2 s later the
// "Ten obszar" list replaced it. The camera fit after the tap made the feed
// follow the map, and a new feed area closes the panel (useSpotGroupPanel).
test("G04: a place's list keeps its panel; only a zoom or a city lets the feed follow the camera", () => {
  const press = read("src/features/map/view/useLevelPress.ts");
  assert.match(press, /onCameraMoveByTap\(action\.kind !== "group"\);/);
  const layer = read("src/features/map/view/MapLayerSection.tsx");
  assert.match(layer, /onCameraMoveByTap: \(feedFollows\) => \{\s+noteLocationInteraction\(\);\s+if \(feedFollows\) mapView\.followNextMove\(\);/);
  // Why it matters: a new feed area closes the panel.
  const panel = read("src/features/map/feed/useSpotGroupPanel.ts");
  assert.match(panel, /useEffect\(\(\) => \{\s+setSpotGroup\(null\);[\s\S]*\}, \[activeFeedArea, activeHubId, feedFollowingOnly\]\);/);
  // The web: only the zoom case and a city set feedFollowsNextMoveRef.
  const web = read("webapp/src/features/map/MapLayerSection.tsx");
  assert.match(web, /if \(tap\.kind === "zoom"\) return void \(\(current\.feedFollowsNextMoveRef\.current = true\)/);
  assert.match(web, /current\.openSpotGroup\(spotGroupOf\(group\)\);\s+fitSpotGroup\(/);
});
