import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { pinLandMotion } = await import(new URL("../src/ui/tokens/pinLandMotion.ts", import.meta.url).href);
const { springSamples } = await import(new URL("../webapp/src/lib/springEasing.ts", import.meta.url).href);
// By URL, so the app's type check does not follow them into the web app.
const { createPinLanding } = await import(new URL("../src/features/map/pinLanding.ts", import.meta.url).href);
const { playPinLanding } = await import(new URL("../webapp/src/features/map/playPinLanding.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("a marked post is held off the map until its landing ends", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const landing = createPinLanding();
  let changes = 0;
  landing.subscribe(() => (changes += 1));
  assert.equal(landing.held(), null);
  landing.mark("a");
  assert.equal(landing.held(), "a");
  assert.equal(landing.waiting("a"), true);
  assert.equal(landing.waiting("b"), false);
  assert.equal(landing.take("b"), false);
  assert.equal(landing.take("a"), true);
  assert.equal(landing.take("a"), false, "a landing plays once");
  assert.equal(landing.waiting("a"), false);
  assert.equal(landing.held(), "a", "the map still leaves the pin to the landing");
  t.mock.timers.tick(pinLandMotion.waitMs * 2);
  assert.equal(landing.held(), "a", "the wait does not end a landing that plays");
  landing.end("b");
  assert.equal(landing.held(), "a");
  landing.end("a");
  assert.equal(landing.held(), null);
  assert.equal(changes, 2);
});

test("a pin that never reaches the map is let go after the wait", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const landing = createPinLanding();
  let changes = 0;
  const stop = landing.subscribe(() => (changes += 1));
  landing.mark("a");
  t.mock.timers.tick(pinLandMotion.waitMs - 1);
  assert.equal(landing.held(), "a");
  t.mock.timers.tick(1);
  assert.equal(landing.held(), null);
  assert.equal(landing.take("a"), false);
  assert.equal(changes, 2);
  stop();
  landing.mark("b");
  assert.equal(changes, 2);
});

test("a newer post takes the landing over", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const landing = createPinLanding();
  landing.mark("a");
  t.mock.timers.tick(pinLandMotion.waitMs - 1);
  landing.mark("b");
  t.mock.timers.tick(1);
  assert.equal(landing.held(), "b", "the first post's wait does not end the second");
});

test("the pin gives way once: about 2% past its height, then at rest", () => {
  const points = springSamples(pinLandMotion.spring, pinLandMotion.settleMs);
  const overshoot = (Math.max(...points) - 1) * (1 - pinLandMotion.squash.y);
  assert.ok(overshoot > 0.012 && overshoot < 0.028, `the pin passes its height by ${overshoot}`);
  assert.ok(Math.abs(points.at(-2) - 1) < 0.02);
});

// Enough of a browser to play the landing on a stand-in pin.
function stage(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const frames = [];
  let clock = 0;
  const animated = (name) => {
    const el = { name, animations: [], children: [], style: { setProperty: (key, value) => (el.style[key] = value) } };
    el.animate = (keyframes, options) => {
      const animation = { keyframes, options, cancelled: false, cancel: () => (animation.cancelled = true) };
      el.animations.push(animation);
      return animation;
    };
    el.appendChild = (child) => el.children.push(child);
    el.remove = () => (el.removed = true);
    return el;
  };
  const globals = {
    document: { documentElement: {}, createElement: () => animated("wave") },
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    requestAnimationFrame: (run) => frames.push(run),
    cancelAnimationFrame: () => frames.splice(0),
    performance: { now: () => clock },
  };
  const before = Object.fromEntries(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  t.after(() => {
    for (const [key, descriptor] of Object.entries(before)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const element = animated("pin");
  const canvas = animated("canvas");
  const rings = [];
  let done = 0;
  const stop = playPinLanding({
    element,
    canvas,
    look: { kind: "meetup", life: 80 },
    redraw: (look) => rings.push(look.life),
    onDone: () => (done += 1),
  });
  const frame = (at) => {
    clock = at;
    for (const run of frames.splice(0)) run(at);
  };
  return { canvas, element, frame, rings, stop, done: () => done, tick: (ms) => t.mock.timers.tick(ms) };
}

test("the pin falls, gives way and settles in one move, on top of its own scale", (t) => {
  const { canvas } = stage(t);
  const { dropPx, dropMs, squash, squashMs, settleMs } = pinLandMotion;
  const [fall, fade] = canvas.animations;
  const total = dropMs + squashMs + settleMs;
  assert.equal(fall.options.duration, total);
  assert.equal(fall.options.composite, "add");
  assert.equal(fall.options.fill, undefined, "nothing holds the pin's transform after it lands");
  assert.deepEqual(fall.keyframes.transform, [
    `translateY(${-dropPx}px) scale(1, 1)`,
    "translateY(0px) scale(1, 1)",
    `translateY(0px) scale(${squash.x}, ${squash.y})`,
    "translateY(0px) scale(1, 1)",
  ]);
  assert.deepEqual(fall.keyframes.offset, [0, dropMs / total, (dropMs + squashMs) / total, 1]);
  assert.deepEqual(fade.keyframes.opacity, [0, 1]);
});

test("the ring on the map starts as the pin touches it, in the pin's colour", (t) => {
  const { element } = stage(t);
  const [wave] = element.children;
  assert.equal(wave.className, "spot-open-pin-wave");
  assert.equal(wave.style.color, "#F2B866");
  assert.equal(wave.animations[0].options.delay, pinLandMotion.dropMs);
  assert.equal(wave.animations[0].options.fill, undefined, "the ring is not seen before the pin lands");
  assert.equal(wave.animations[0].keyframes.opacity.at(-1), 0);
});

test("the time ring is empty during the fall and full at the end", (t) => {
  const { done, element, frame, rings, tick } = stage(t);
  const { dropMs, ringMs } = pinLandMotion;
  assert.deepEqual(rings, [0]);
  frame(dropMs);
  assert.equal(rings.at(-1), 0);
  frame(dropMs + ringMs / 2);
  assert.ok(rings.at(-1) > 0 && rings.at(-1) < 80);
  frame(dropMs + ringMs);
  assert.equal(rings.at(-1), 80);
  const painted = rings.length;
  frame(dropMs + ringMs + 100);
  assert.equal(rings.length, painted, "nothing is painted once the ring is whole");
  assert.equal(done(), 0);
  tick(2000);
  assert.equal(done(), 1);
  assert.equal(element.children[0].removed, true);
});

test("a landing stopped early leaves the whole pin and ends once", (t) => {
  const { canvas, done, frame, rings, stop, tick } = stage(t);
  frame(pinLandMotion.dropMs + 10);
  stop();
  assert.equal(canvas.animations[0].cancelled, true);
  assert.equal(rings.at(-1), 80);
  assert.equal(done(), 1);
  tick(5000);
  stop();
  assert.equal(done(), 1);
});

test("publishing marks the landing, and the map leaves that pin to it", () => {
  const publish = read("../src/features/map/composer/usePublishSpot.ts");
  assert.match(publish, /\(showPublished \?\? setSelected\)\(makeSpotWithMetrics\(published\)\);/);
  const composer = read("../webapp/src/features/map/controller/useComposerController.ts");
  assert.match(composer, /if \(!prefersReducedMotion\(\)\) pinLanding\.mark\(spot\.id\);/);
  assert.match(composer, /if \(c\.wide\) setSelected\(spot\);\s+else showOnMap\.current\(spot\);/);
  assert.match(read("../webapp/src/features/map/MapScreen.tsx"), /c12\.bindShowOnMap\(ctx\.showSpotOnMap\);/);
  assert.match(read("../webapp/src/features/map/mapLayers.ts"), /\["feature-state", "landing"\], false\], 0, 1\]/);
  assert.match(read("../webapp/src/features/map/useGroupTransitions.ts"), /kind === "appear" && marker\.shape === "pin" && pinLanding\.waiting\(marker\.key\)/);
  const marker = read("../webapp/src/features/map/useOpenSpotMarker.ts");
  assert.match(marker, /const lands = pinLanding\.take\(target\.key\);/);
  assert.match(marker, /setFeatureState\(\{ source: SPOT_SOURCE_ID, id: spotFeatureId\(level, id\) \}, \{ landing \}\)/);
});

test("the guidelines carry the landing numbers", () => {
  const guidelines = read("../docs/UI_GUIDELINES.md");
  const { dropPx, dropMs, squash, settleMs, ringMs, waitMs } = pinLandMotion;
  assert.ok(guidelines.includes(`falls ${dropPx}px onto its\n  place in ${dropMs}ms`));
  assert.ok(guidelines.includes(`(${Math.round((squash.x - 1) * 100)}% wider, ${Math.round((1 - squash.y) * 100)}% lower)`));
  assert.ok(guidelines.includes(`about ${settleMs}ms`));
  assert.ok(guidelines.includes(`from empty in ${ringMs}ms`));
  assert.ok(guidelines.includes(`within ${waitMs / 1000}\n  seconds`));
});
