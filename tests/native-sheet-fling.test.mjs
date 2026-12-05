import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const math = await import("../src/features/map/feed/sheetSettleMath.ts");
const web = await import(new URL("../webapp/src/features/map/sheetMotionMath.ts", import.meta.url).href);
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the web and the app settle the feed sheet with the same math", () => {
  for (const name of ["isFling", "rubberBand", "rubberBandInverse", "settleDurationMs"]) assert.equal(web[name], math[name], name);
  assert.equal(math.settleDurationMs(0, 600), 180);
  assert.equal(math.settleDurationMs(600, 600), 260);
  assert.equal(web.settleEasing(100, 0, 200), "cubic-bezier(0.2, 0, 0, 1)");
  assert.equal(math.settleCurveY1(-100, -1000, 200), 0.4);
  assert.equal(math.isFling(-300, -300), true);
  assert.equal(math.isFling(-300, 299), false);
  assert.ok(math.rubberBand(1000) < 72);
  assert.ok(Math.abs(math.rubberBand(math.rubberBandInverse(30)) - 30) < 1e-9);
});

test("the app's sheet rides a spring after a throw and gives under its lowest stop", () => {
  const sheet = source("src/features/map/feed/useFeedSheet.ts");
  assert.match(sheet, /withClamp\(limit, withSpring\(to, \{ \.\.\.FLING_SPRING, velocity: speed \}\)\)/);
  assert.match(sheet, /const pass = to < stops\.full \? sheetFlingMotion\.passMaxPx : 0;/);
  assert.match(sheet, /feedStops\.peek - rubberBand\(feedStops\.peek - at\)/);
  assert.match(sheet, /feedStops\.peek - rubberBandInverse\(feedStops\.peek - shown\)/);
  assert.match(sheet, /settleTo\(from, to, -event\.velocityY, feedStops\)/);
  // A gesture the system took slides back to the stop it left, with no new level.
  assert.match(sheet, /if \(!success\) \{\s*const back = feedTarget\.value;[\s\S]*?return;\s*\}/);
  assert.match(sheet, /useLayoutEffect\(\(\) => \{\s*const to = feedStops\[levelRef\.current\];/);
  assert.match(source("webapp/src/features/map/sheetMotionMath.ts"), /from "@shared\/features\/map\/feed\/sheetSettleMath"/);
});
