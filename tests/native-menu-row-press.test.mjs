import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// react-native Pressability: on press-in a Pressable measures itself in the
// shadow tree, and a move outside that box plus these offsets presses out,
// so the release is no tap.
const RETENTION = { top: 20, left: 20, right: 20, bottom: 30 };
const pressability = read("node_modules/react-native/Libraries/Pressability/Pressability.js");

// The account menu (WindowMenu): right edge on the avatar's, grown from the
// avatar's middle (transformOrigin "100% 0%" plus the pivot).
const AVATAR = { left: 330, top: 40, size: 40 };
const MENU = { width: 240, right: AVATAR.left + AVATAR.size, top: AVATAR.top + AVATAR.size + 4 };
const PIVOT = { x: -AVATAR.size / 2, y: -(AVATAR.size / 2 + 4) };
const ROWS = [56, 48, 48, 48, 48, 48, 48];

const rowBoxes = () => {
  let y = MENU.top + 4;
  return ROWS.map((height) => {
    const box = { left: MENU.right - MENU.width, right: MENU.right, top: y, bottom: y + height };
    y += height;
    return box;
  });
};

// Where the shadow tree puts a row while it holds the menu at `scale`.
const measuredAt = (box, scale) => {
  const origin = { x: MENU.right, y: MENU.top };
  const map = (x, y) => ({
    x: origin.x + PIVOT.x * (1 - scale) + scale * (x - origin.x),
    y: origin.y + PIVOT.y * (1 - scale) + scale * (y - origin.y),
  });
  const a = map(box.left, box.top);
  const b = map(box.right, box.bottom);
  return { left: a.x, top: a.y, right: b.x, bottom: b.y };
};

const staysOn = (region, touch) =>
  touch.x > region.left - RETENTION.left &&
  touch.x < region.right + RETENTION.right &&
  touch.y > region.top - RETENTION.top &&
  touch.y < region.bottom + RETENTION.bottom;

// A finger on a row's label, then the first small move a real finger makes.
const fingerOn = (box) => ({ x: box.left + 56, y: (box.top + box.bottom) / 2 + 1 });

test("Pressable still decides a tap by the box it measured on press-in", () => {
  assert.match(pressability, /_measureResponderRegion\(\): void/);
  assert.match(pressability, /this\._responderID\.measure\(this\._measureCallback\)/);
  assert.match(pressability, /bottom: 30,\s*left: 20,\s*right: 20,\s*top: 20,/);
});

test("a menu measured at its start scale loses most taps on its rows, at full size none", () => {
  const boxes = rowBoxes();
  const lostAtStart = boxes.filter((box) => !staysOn(measuredAt(box, 0.6), fingerOn(box)));
  assert.ok(lostAtStart.length >= boxes.length - 1, `lost ${lostAtStart.length} of ${boxes.length}`);
  for (const box of boxes) assert.ok(staysOn(measuredAt(box, 1), fingerOn(box)));
});

test("the pop grow commits the menu only at full size: it rests at 1 and commits once settled", () => {
  const grow = read("src/ui/motion/usePopGrow.ts");
  assert.match(grow, /const scale = useSharedValue<number>\(1\);/);
  assert.match(grow, /if \(!shown\) \{\s*scale\.value = 1;\s*opacity\.value = 0;/);
  assert.match(grow, /scale\.value = menuMotion\.fromScale;\s*scale\.value = withSpring\(1, menuMotion\.spring, \(finished\) => \{\s*if \(finished\) runOnJS\(setSettled\)\(true\);/);
  assert.match(grow, /if \(!shown && settled\) setSettled\(false\);/);
  assert.match(grow, /AT_REST = \{ opacity: 1, transform: \[\{ translateX: 0 \}, \{ translateY: 0 \}, \{ scale: 1 \}\] \}/);
  assert.match(grow, /return shown && settled \? \[style, AT_REST\] : style;/);
  const menu = read("src/ui/overlays/Menu.tsx");
  assert.equal(menu.match(/usePopGrow\(/g)?.length, 2);
  assert.match(read("src/ui/overlays/MenuRows.tsx"), /<Pressable\s+key=\{item\.key\}/);
});
