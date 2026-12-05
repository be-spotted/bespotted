import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { sheetGrowMotion } = await import(new URL("../src/ui/tokens/sheetGrowMotion.ts", import.meta.url).href);
const { sheetPullMotion } = await import(new URL("../src/ui/tokens/sheetPullMotion.ts", import.meta.url).href);
// By URL, so the app's type check does not follow them into the web app.
const { markOrigin } = await import(new URL("../webapp/src/ui/tapOrigin.ts", import.meta.url).href);
const { enterLayer, growKeyframes, pullOf } = await import(new URL("../webapp/src/ui/sheetGrow.ts", import.meta.url).href);
const { pullGoesBack, pullSpeed, watchSheetPull } = await import(new URL("../webapp/src/ui/sheetPull.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

// A phone 390x844 with a card in the row at the bottom.
const screen = { left: 0, top: 0, right: 390, height: 844 };
const cardRect = { left: 16, top: 730, right: 342, bottom: 834 };
const card = { getBoundingClientRect: () => cardRect, closest: () => null, isConnected: true };

function withBrowser(t) {
  const timers = [];
  const globals = {
    getComputedStyle: () => ({ borderTopLeftRadius: "16px" }),
    window: {
      matchMedia: () => ({ matches: false }),
      setTimeout: (run) => timers.push(run),
      clearTimeout: () => undefined,
    },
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
  return timers;
}

// A post's layer opened from the card, with what the pull's listeners need.
function openLayer({ fromCard = true } = {}) {
  const handlers = {};
  const el = { animations: [], style: {}, parentNode: null, isConnected: true, getBoundingClientRect: () => screen };
  el.closest = () => null;
  el.animate = (keyframes, options) => el.animations.push({ keyframes, options });
  el.addEventListener = (type, handler) => (handlers[type] = handler);
  el.removeEventListener = (type) => delete handlers[type];
  markOrigin(fromCard ? card : null, 0);
  enterLayer(el, 0);
  el.animations.length = 0;
  return { el, handlers };
}

const touchOn = (scrollTop = 0, typing = false) =>
  Object.assign(new Element(), {
    closest: (selector) => (selector.startsWith("textarea") ? (typing ? {} : null) : { scrollTop }),
  });

function finger(handlers, target) {
  let at = 0;
  const event = (type, x, y) => {
    at += 16;
    const moved = { type, target, touches: type === "touchend" ? [] : [{ clientX: x, clientY: y }], timeStamp: at, cancelable: true, prevented: false };
    moved.preventDefault = () => (moved.prevented = true);
    handlers[type](moved);
    return moved;
  };
  return {
    down: (x, y) => event("touchstart", x, y),
    move: (x, y) => event("touchmove", x, y),
    up: () => event("touchend"),
  };
}

test("a pull goes back when it is far enough, or fast enough to get there", () => {
  const reach = 730;
  assert.equal(pullGoesBack(100, 0, reach), false);
  assert.equal(pullGoesBack(sheetPullMotion.closePx + 1, 0, reach), true);
  assert.equal(pullGoesBack(45, 1000, reach), true, "a flick");
  assert.equal(pullGoesBack(45, -1000, reach), false, "a finger going back up takes nothing along");
  assert.equal(pullGoesBack(70, 0, sheetPullMotion.minReachPx), true, "a short way back closes at its own share");
  assert.equal(pullSpeed([{ y: 0, at: 0 }, { y: 100, at: 400 }, { y: 150, at: 440 }, { y: 200, at: 480 }]), 1250);
  assert.equal(pullSpeed([]), 0);
});

test("the pulled screen is the window it grew through, that share of the way back", (t) => {
  withBrowser(t);
  const { el } = openLayer();
  const pull = pullOf(el);
  assert.equal(pull.reach, cardRect.top, "the top of the screen follows the finger");
  pull.show(0.5);
  const half = growKeyframes({ ...cardRect, radius: 16 }, screen, 0.5);
  assert.equal(el.style.transform, half.transform[1]);
  assert.equal(el.style.clipPath, half.clipPath[1]);
  assert.equal(el.style.transform, "translateY(365px)");
  pull.settle();
  assert.deepEqual([el.style.transform, el.style.clipPath], ["", ""]);
  const [back] = el.animations;
  assert.deepEqual(back.keyframes.transform, ["translateY(365px)", "translateY(0px)"]);
  assert.equal(back.options.duration, sheetPullMotion.settleMs);
  assert.equal(back.options.easing, "cubic-bezier(0.2, 0, 0, 1)", "it comes back without a spring: nothing is above it");
});

test("a screen with nothing to go back into follows the finger whole", (t) => {
  withBrowser(t);
  const { el } = openLayer({ fromCard: false });
  const pull = pullOf(el);
  assert.equal(pull.reach, screen.height);
  pull.show(0.25);
  assert.deepEqual([el.style.transform, el.style.clipPath], ["translateY(211px)", "none"]);
});

test("a finger going down from the top pulls the post, and letting go far enough goes back once", (t) => {
  withBrowser(t);
  const { el, handlers } = openLayer();
  let back = 0;
  watchSheetPull(el, () => (back += 1));
  const touch = finger(handlers, touchOn());
  touch.down(195, 300);
  assert.equal(touch.move(195, 304).prevented, false, "not a pull yet");
  assert.equal(el.style.transform, undefined);
  touch.move(195, 310);
  assert.equal(el.style.transform, "translateY(0px)", "it starts from where the finger is, with no jump");
  const moved = touch.move(195, 510);
  assert.equal(moved.prevented, true, "the page does not scroll under a pull");
  assert.equal(el.style.transform, "translateY(200px)");
  touch.up();
  assert.equal(back, 1);
});

test("let go early, the post comes back whole", (t) => {
  withBrowser(t);
  const { el, handlers } = openLayer();
  let back = 0;
  watchSheetPull(el, () => (back += 1));
  const touch = finger(handlers, touchOn());
  touch.down(195, 300);
  touch.move(195, 310);
  // Slow enough that its speed carries it nowhere.
  for (let y = 312; y <= 360; y += 2) touch.move(195, y);
  touch.up();
  assert.equal(back, 0);
  assert.equal(el.style.transform, "");
  assert.equal(el.animations.length, 1);
});

test("a scrolled post scrolls, a sideways move swipes and a field keeps its touches", (t) => {
  withBrowser(t);
  const cases = [
    ["scrolled down", touchOn(120), [195, 500]],
    ["sideways first", touchOn(), [330, 330]],
    ["in the reply field", touchOn(0, true), [195, 500]],
  ];
  for (const [name, target, [x, y]] of cases) {
    const { el, handlers } = openLayer();
    let back = 0;
    watchSheetPull(el, () => (back += 1));
    const touch = finger(handlers, target);
    touch.down(195, 300);
    assert.equal(touch.move(x, y).prevented, false, name);
    touch.up();
    assert.equal(el.style.transform, undefined, name);
    assert.equal(back, 0, name);
  }
});

test("the way back from a pull goes on from where the finger left it", () => {
  const grow = read("../webapp/src/ui/sheetGrow.ts");
  assert.match(grow, /const pull = pulled\.get\(layer\) \?\? 0;\s+queueMicrotask/);
  assert.match(grow, /growKeyframes\(liveBox\(origin\), rect, 1 - pull\)/);
  assert.match(grow, /Math\.max\(sheetPullMotion\.minBackMs, sheetGrowMotion\.backMs \* \(1 - pull\)\)/);
  assert.match(grow, /ghost\.style\.transform = "";\s+ghost\.style\.clipPath = "";/);
  assert.ok(sheetPullMotion.minBackMs < sheetGrowMotion.backMs);
});

test("only the post is pulled back, through the same Back as its arrow", () => {
  const detail = read("../webapp/src/features/spots/SpotDetailSheet.tsx");
  assert.match(detail, /const goBack = \(\) => ctx\.navigateBack\(ctx\.closeSpotDetail\);/);
  assert.match(detail, /className="detail-sheet" onPullBack=\{goBack\}/);
  assert.match(detail, /nav=\{\{ kind: "back", language, onClick: goBack \}\}/);
  const sheet = read("../webapp/src/ui/Sheet.tsx");
  assert.match(sheet, /if \(node && pulls\) return watchSheetPull\(node, \(\) => pullBack\.current\?\.\(\)\);/);
});
