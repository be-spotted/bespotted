import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Device test 2 G08: a post opened while the share sheet covered the app stayed
// at the Sheet's entry start (half opacity, 24dp low) after its animation.
test("an entry settles to its final look as a plain style once its time is up", () => {
  const enter = read("src/ui/motion/useEnter.ts");
  assert.match(enter, /const SETTLED = \{ opacity: 1, transform: \[\{ translateY: 0 \}\] \};/);
  assert.match(enter, /setTimeout\(\(\) => \{\n\s*progress\.value = 1;\n\s*setSettled\(true\);\n\s*\}, ms \+ SETTLE_GRACE_MS\);/);
  assert.match(enter, /return \(\) => clearTimeout\(timer\);/);
  assert.match(enter, /return settled \? SETTLED : entering;/);
  // A Sheet grows or rises on the UI thread and is put whole once its time is up.
  const grow = read("src/ui/overlays/useSheetGrow.ts");
  assert.match(grow, /if \(!latest\.current\.closing\) whole\(latest\.current\.values\);\n\s*\}, ms \+ SETTLE_GRACE_MS\);/);
  assert.match(grow, /for \(const value of \[grow\.share, grow\.drop, grow\.alpha\]\) cancelAnimation\(value\);/);
});
