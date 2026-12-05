import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (relPath) =>
  readFileSync(new URL(`../${relPath}`, import.meta.url), "utf8");

test("closeSpotDetail stays memoized for the layer stack's closers", () => {
  assert.match(source("src/features/map/replies/useReplies.ts"), /const closeSpotDetail = useCallback\(/);
});

test("Profile sheet dismisses profile when opening a spot", () => {
  const profileSheet = source("src/features/map/view/ProfileSheet.tsx");

  // A post from a profile row closes the profile, kept drawn under the post; Back restores it.
  assert.match(
    profileSheet,
    /openSpotDetail: \(spot\) => \{\s*onLeaveForPost\(true\);\s*leave\(false\);\s*latest\.current\.openSpotDetail\(spot\);\s*\}/,
  );
});

test("Map layer disables pitch gestures and explicitly enables rotation", () => {
  const mapLayer = source("src/features/map/view/MapLayerSection.tsx");

  assert.match(mapLayer, /touchPitch=\{false\}/);
  assert.match(mapLayer, /touchRotate=\{true\}/);
});

test("Expo config registers MapLibre gesture tuning plugin", () => {
  const appConfig = source("app.config.ts");
  const plugin = source("plugins/withMapLibreGestures.js");
  const patchScript = source("scripts/patch-maplibre-gestures.mjs");

  assert.match(appConfig, /"\.\/plugins\/withMapLibreGestures"/);

  // Plugin tunes dimensions for low-DPI touchscreens
  assert.match(plugin, /mapbox_defaultScaleSpanSinceStartThreshold/);
  assert.match(plugin, /20dp/);
  assert.match(plugin, /maplibre_minimum_scale_speed/);
  assert.match(plugin, /1\.2dp/);
  assert.match(plugin, /mapbox_internalMinSpan24/);
  assert.match(plugin, /3mm/);

  // Patch script disables rotate suppression during scaling
  assert.match(patchScript, /setDisableRotateWhenScaling\(false\)/);
});
