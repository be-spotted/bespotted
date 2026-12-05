import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { sheetGrowMotion } = await import(new URL("../src/ui/tokens/sheetGrowMotion.ts", import.meta.url).href);
// By URL, so the app's type check does not follow it into the web app.
const { goingBack, markGoingBack, markOrigin, onTap, takeOrigin } = await import(
  new URL("../webapp/src/ui/tapOrigin.ts", import.meta.url).href
);
const { enterLayer, growKeyframes } = await import(new URL("../webapp/src/ui/sheetGrow.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// A phone 390x844 with a card in the row at the bottom.
const screen = { left: 0, top: 0, right: 390, height: 844 };
const cardRect = { left: 16, top: 730, right: 342, bottom: 834 };
const card = (rect = cardRect) => ({ getBoundingClientRect: () => rect, closest: () => null });

function withBrowser(t, { reduced = false, menuButton = null } = {}) {
  const globals = {
    getComputedStyle: () => ({ borderTopLeftRadius: "16px" }),
    window: { matchMedia: () => ({ matches: reduced }) },
    document: { querySelector: () => menuButton },
    Element: class {},
  };
  const before = Object.fromEntries(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  t.after(() => {
    for (const [key, descriptor] of Object.entries(before)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
}

const layer = ({ wide = false } = {}) => {
  const el = { animations: [], style: {}, parentNode: null, getBoundingClientRect: () => screen };
  el.closest = () => (wide ? {} : null);
  el.animate = (keyframes, options) => el.animations.push({ keyframes, options });
  return el;
};

test("the screen starts as the control's window, with its top on the control's top", () => {
  const frames = growKeyframes({ ...cardRect, radius: 16 }, screen);
  assert.deepEqual(frames.transform, ["translateY(730px)", "translateY(0px)"]);
  assert.deepEqual(frames.clipPath, ["inset(0px 48px 740px 16px round 16px)", "inset(0px 0px 0px 0px round 0px)"]);
});

test("a control above a lower sheet moves the sheet up to it, and the window stays inside", () => {
  const sheet = { left: 0, top: 340, right: 390, height: 504 };
  const frames = growKeyframes({ left: 330, top: 8, right: 374, bottom: 52, radius: 22 }, sheet);
  assert.equal(frames.transform[0], "translateY(-332px)");
  const off = growKeyframes({ left: -8, top: 700, right: 400, bottom: 804, radius: 16 }, screen);
  assert.equal(off.clipPath[0], "inset(0px 0px 740px 0px round 16px)");
});

test("a tap is claimed once, and only soon after it", (t) => {
  withBrowser(t);
  markOrigin(card(), 1000);
  assert.deepEqual(takeOrigin(1000 + sheetGrowMotion.claimMs)?.box, { ...cardRect, radius: 16 });
  assert.equal(takeOrigin(1000), null, "and the tap is spent");
  markOrigin(card(), 1000);
  assert.equal(takeOrigin(1001 + sheetGrowMotion.claimMs), null, "a screen that opens later rises like before");
});

test("a menu row opens from the menu's button, and the map from the finger", (t) => {
  const button = card({ left: 334, top: 12, right: 378, bottom: 56 });
  withBrowser(t, { menuButton: button });
  const row = Object.assign(new Element(), { closest: (selector) => (selector === "[role='menu']" ? {} : null) });
  onTap({ target: row, detail: 1 }, 0);
  assert.equal(takeOrigin(0)?.el, button);
  const map = Object.assign(new Element(), { closest: () => null });
  onTap({ target: map, detail: 1, clientX: 200, clientY: 400 }, 0);
  const half = sheetGrowMotion.pointPx / 2;
  assert.deepEqual(takeOrigin(0)?.box, { left: 200 - half, top: 400 - half, right: 200 + half, bottom: 400 + half, radius: half });
  onTap({ target: map, detail: 0 }, 0);
  assert.equal(takeOrigin(0), null, "a key press has no place");
});

test("the screen grows in place of the sheet's own rise, in 320ms without a spring", (t) => {
  withBrowser(t);
  markOrigin(card());
  const el = layer();
  enterLayer(el);
  assert.equal(el.style.animation, "none");
  const [grow, fade] = el.animations;
  assert.equal(grow.options.duration, sheetGrowMotion.ms);
  assert.equal(grow.options.easing, "cubic-bezier(0.2, 0, 0, 1)");
  assert.equal(grow.options.fill, undefined, "nothing clips or moves the screen once it is open");
  assert.deepEqual(fade.keyframes.opacity, [0, 1]);
  assert.equal(fade.options.duration, sheetGrowMotion.fadeMs);
});

test("without a tap it rises, after Back it only appears, and wide or reduced it keeps its own way", (t) => {
  withBrowser(t);
  const plain = layer();
  enterLayer(plain);
  assert.deepEqual([plain.animations.length, plain.style.animation], [0, undefined]);
  markOrigin(card(), 0);
  markGoingBack(0);
  assert.equal(goingBack(sheetGrowMotion.backWindowMs - 1), true);
  assert.equal(takeOrigin(0), null, "the Back button is no place to grow from");
  const again = layer();
  enterLayer(again, 10);
  assert.deepEqual([again.animations.length, again.style.animation], [0, "none"]);
  onTap({ target: null, detail: 0 }, 20);
  assert.equal(goingBack(30), false, "the next tap ends it");
  markOrigin(card());
  const wide = layer({ wide: true });
  enterLayer(wide);
  assert.deepEqual([wide.animations.length, wide.style.animation], [0, undefined]);
});

test("with reduced motion nothing moves", (t) => {
  withBrowser(t, { reduced: true });
  markOrigin(card());
  const still = layer();
  enterLayer(still);
  assert.deepEqual([still.animations.length, still.style.animation], [0, undefined]);
});

test("every sheet and the photo take part, Back marks itself, and a card is its own origin", () => {
  const sheet = read("../webapp/src/ui/Sheet.tsx");
  assert.match(sheet, /enterLayer\(node\);\s+return \(\) => leaveLayer\(node\);/);
  const photo = read("../webapp/src/ui/PhotoViewer.tsx");
  assert.match(photo, /enterLayer\(node\);/);
  assert.match(photo, /leaveLayer\(node\);/);
  assert.match(photo, /ref=\{growRef\}/);
  const back = read("../webapp/src/features/map/controller/useBackStack.ts");
  assert.match(back, /backIntent\.current = true;\s+markGoingBack\(\);\s+close\(\);/);
  const row = read("../webapp/src/features/map/FeedCarousel.tsx");
  assert.match(row, /markOrigin\(event\.currentTarget\.closest\("\.feed-card"\)\);\s+onOpen\(item\);/);
  assert.match(read("../webapp/src/main.tsx"), /installTapOrigins\(\);/);
  assert.match(read("../webapp/src/styles/sheets.css"), /\.sheet-layer,\n\.sheet-ghost \{/);
});

test("the guidelines carry the numbers", () => {
  const guidelines = read("../docs/UI_GUIDELINES.md");
  assert.ok(guidelines.includes(`full size in ${sheetGrowMotion.ms}ms on \`--bs-ease\`, fading in over the first ${sheetGrowMotion.fadeMs}ms`));
  assert.ok(guidelines.includes(`shrinks back into it in ${sheetGrowMotion.backMs}ms`));
});
