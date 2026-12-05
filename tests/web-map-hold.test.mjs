import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { mapHoldMotion } = await import(new URL("../src/ui/tokens/mapHoldMotion.ts", import.meta.url).href);
const { springSamples } = await import(new URL("../webapp/src/lib/springEasing.ts", import.meta.url).href);
const { WEB_HAPTIC_MS } = await import(new URL("../webapp/src/lib/haptics.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const hook = read("../webapp/src/features/map/useMapHold.ts");

test("a hold is longer than a tap and shorter than a wait", () => {
  const { waitMs, holdMs, slopPx } = mapHoldMotion;
  assert.ok(waitMs >= 100, "a tap or the start of a pan shows nothing");
  assert.ok(waitMs + holdMs >= 450 && waitMs + holdMs <= 650, "about the length of a long press");
  assert.ok(slopPx >= 8 && slopPx <= 14, "a finger is never quite still");
  assert.ok(WEB_HAPTIC_MS.hold > 0);
});

test("held to the end the pin answers once, a little over its size", () => {
  const { settle } = mapHoldMotion;
  const points = springSamples(settle.spring, settle.ms);
  // The spring passes its end, so the pin comes a little under its size, once.
  const under = (Math.max(...points) - 1) * (settle.fromScale - 1);
  assert.ok(under > 0 && under < 0.03, `it passes its size by ${under}`);
  assert.ok(Math.abs(points.at(-2) - 1) < 0.02);
});

test("only a finger on the bare map starts a hold", () => {
  assert.match(hook, /if \(!event\.isPrimary \|\| event\.pointerType === "mouse" \|\| event\.target !== map\.getCanvas\(\)\) return;/);
  assert.match(hook, /if \(!latest\.current\.enabled\) return;/);
  assert.match(hook, /if \(!latest\.current\.freeAt\(point\)\) return;/);
  assert.match(hook, /timer: setTimeout\(show, mapHoldMotion\.waitMs\)/);
  const section = read("../webapp/src/features/map/MapLayerSection.tsx");
  assert.match(
    section,
    /enabled: !ctx\.placing && !ctx\.composer && !ctx\.readOnlyGuest && !mapFailed && \(ctx\.wide \|\| !ctx\.fullScreenOpen\),/,
    "the add button's rule: a guest cannot post",
  );
  assert.match(section, /freeAt: \(point\) => !mapRef\.current \|\| !spotFeaturesAt\(mapRef\.current, point\)\.length,/);
  assert.match(section, /const SPOT_TAP_LAYERS = \[\.\.\.SPOT_BODY_LAYERS, CLUSTER_BODY_LAYER\];/);
});

test("a pan, a second finger, a zoom and letting go early call it off", () => {
  assert.match(hook, /Math\.hypot\(event\.clientX - hold\.x, event\.clientY - hold\.y\) > mapHoldMotion\.slopPx\) cancel\(\);/);
  assert.match(hook, /const onDown = \(event: PointerEvent\) => \{\s+\/\/[^\n]*\n\s+cancel\(\);/);
  assert.match(hook, /map\.on\("zoomstart", cancel\);/);
  assert.match(hook, /if \(hold\.ready && event\.type === "pointerup"\) start\(\);\s+else cancel\(\);/);
  assert.match(hook, /\{ transform: \[from, "scale\(0\)"\] \}, \{ duration: mapHoldMotion\.backMs/);
});

test("the post starts as the finger comes up, at the place that was held", () => {
  assert.match(hook, /hold\.ready = true;/);
  assert.match(hook, /playHaptic\("hold"\);/);
  assert.match(hook, /latest\.current\.onHold\(coordinate\);/);
  assert.match(hook, /quietUntil\.current = performance\.now\(\) \+ quietMs;/);
  const section = read("../webapp/src/features/map/MapLayerSection.tsx");
  assert.match(section, /if \(mapHold\.justHeld\(\)\) return;/, "the finger coming up is not a tap on the map");
  assert.match(section, /if \(ctx\.wide\) closePanels\(ctx\);\s+ctx\.startPlacingAt\(place\);/);
  const flow = read("../src/features/map/composer/useComposerFlow.ts");
  assert.match(flow, /const next = place \?\? readMapCenter\(center\);/);
  assert.match(flow, /const startPlacing = useCallback\(\(\) => startPlacingAt\(null\), \[startPlacingAt\]\);/);
});

test("the grown pin gives way to the composer's pin in one commit, or goes back", () => {
  assert.match(hook, /if \(!options\.placing \|\| !grown\.current\) return;\s+clearTimeout\(grown\.current\.timer\);\s+grown\.current\.marker\.remove\(\);/);
  assert.match(hook, /\}, handOverMs\);/);
  assert.match(hook, /pinElement\("hold-pin"\)/, "the same pin the composer places");
  const css = read("../webapp/src/styles/mapPreviews.css");
  assert.match(css, /\.map-hold \{ z-index: 2; pointer-events: none; \}/);
  assert.match(css, /\.map-hold \.hold-pin \{ transform-origin: 50% 100%;/);
});

test("with reduced motion the hold still works and nothing grows", () => {
  assert.match(hook, /if \(!prefersReducedMotion\(\)\) \{\s+pin\.animate\(\{ transform: \["scale\(0\)", "scale\(1\)"\] \}/);
  assert.match(hook, /if \(!pin \|\| prefersReducedMotion\(\)\) return remove\(\);/);
});
