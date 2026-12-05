import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { holdRingTurns, HOLD_RING } = await import(new URL("../src/features/map/view/holdRing.ts", import.meta.url).href);
const { createHaptics } = await import(new URL("../src/lib/hapticFeedback.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// Clockwise degrees from the top that a half ring (its bottom and left
// sides, 135 to 315) covers after a turn, inside the clip it sits in.
const shown = (turn, clip) => {
  const covered = [];
  for (let angle = 0; angle < 360; angle += 1) {
    const local = (((angle - turn) % 360) + 360) % 360;
    const inArc = local >= 135 && local < 315;
    const inClip = clip === "right" ? angle < 180 : angle >= 180;
    if (inArc && inClip) covered.push(angle);
  }
  return covered;
};

test("the hold ring closes clockwise from the top, as the web's SVG ring", () => {
  for (const progress of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
    const { right, left } = holdRingTurns(progress);
    const total = shown(right, "right").length + shown(left, "left").length;
    assert.ok(Math.abs(total - 360 * progress) <= 1, `${progress}: ${total} degrees`);
    if (progress > 0) assert.equal(shown(right, "right")[0], 0, "it starts at the top");
  }
  assert.equal(HOLD_RING.box, 56);
  assert.equal(HOLD_RING.diameter, 53);
});

test("a held finger is felt as a long press, a card snap as a tick", () => {
  const calls = [];
  const engine = {
    androidHaptic: async (type) => void calls.push(`android:${type}`),
    lightImpact: async () => void calls.push("light"),
    successNotification: async () => void calls.push("success"),
  };
  createHaptics("android", engine)("hold");
  createHaptics("android", engine)("cardSnap");
  createHaptics("ios", engine)("hold");
  assert.deepEqual(calls, ["android:long-press", "android:clock-tick", "light"]);
  assert.match(read("../src/lib/haptics.ts"), /"long-press": Haptics\.AndroidHaptics\.Long_Press/);
});

test("the hold is a long press over the map that keeps the map's own gestures until it fires", () => {
  const hook = read("../src/features/map/view/useMapHold.ts");
  assert.match(hook, /\.minDuration\(waitMs \+ holdMs\)/);
  assert.match(hook, /\.maxDistance\(slopPx\)/);
  assert.match(hook, /if \(event\.numberOfTouches > 1\) manager\.fail\(\);/);
  assert.match(hook, /if \(place\.value === TAKEN\) manager\.fail\(\);/);
  assert.match(hook, /runOnJS\(done\)\(\);/);
  assert.match(hook, /playHaptic\("hold"\)/);
  assert.match(hook, /withSpring\(1, answer\.spring\)/);
  assert.match(hook, /useLayoutEffect\(\(\) => \{\s*if \(!placing\) return;/);
  assert.doesNotMatch(hook, /useState/, "no render while a finger is down");

  const section = read("../src/features/map/view/MapLayerSection.tsx");
  assert.match(section, /enabled: !placing && !ctx\.composer && !ctx\.readOnlyGuest && !covered,/);
  assert.match(section, /onHold: ctx\.startPlacingAt,/);
  assert.match(section, /if \(mapHold\.justHeld\(\)\) return;/);
  assert.match(section, /<GestureDetector gesture=\{mapHold\.gesture\}>\s*<View collapsable=\{false\} style=\{\[StyleSheet\.absoluteFill, [^\n]*\}>\s*<MapView/);
  assert.match(section, /layers: \[\.\.\.SPOT_PIN_LAYERS, SPOT_HUB_LAYER\]/);
  assert.match(read("../src/features/map/view/sectionFields.ts"), /startPlacingAt: "handler",/);
});

test("discarding a new post eases the native map back to where the composer opened", () => {
  const hook = read("../src/features/map/view/useComposerExitCamera.ts");
  assert.match(hook, /if \(current && !before\.current\) before\.current = \{ center: current\.center, zoom: current\.zoom, duration: target\.duration \};/);
  assert.match(hook, /mapPlaceChoice\.chose\(\);\s*latest\.current\.mapCamera\.current\?\.flyTo\(\{ \.\.\.back, padding: NO_PADDING \}\);/);
  assert.match(hook, /if \(!composer\) before\.current = null;/);
  const screen = read("../src/features/map/MapScreen.tsx");
  assert.match(screen, /camera: composerExit\.camera, resetComposerDraft: composerExit\.resetComposerDraft,/);
});
