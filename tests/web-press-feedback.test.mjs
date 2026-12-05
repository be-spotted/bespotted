import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { pressMotion } = await import(new URL("../src/ui/tokens/pressMotion.ts", import.meta.url).href);
const { springEasing, springSamples } = await import(new URL("../webapp/src/lib/springEasing.ts", import.meta.url).href);
const { installPressFeedback, PRESSABLE } = await import(new URL("../webapp/src/lib/pressFeedback.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("the release spring passes its size once, by about 1% of the control, and ends at rest", () => {
  const points = springSamples(pressMotion.spring, pressMotion.settleMs);
  assert.equal(points[0], 0);
  assert.equal(points.at(-1), 1);
  const peak = Math.max(...points);
  const overshoot = (peak - 1) * (1 - pressMotion.scale);
  assert.ok(overshoot > 0.005 && overshoot < 0.015, `the control overshoots by ${overshoot}`);
  assert.ok(Math.abs(points.at(-2) - 1) < 0.02, "the spring has settled by the end of its time");
  assert.match(springEasing(pressMotion.spring, pressMotion.settleMs), /^linear\(0, [\d., ]+, 1\)$/);
});

test("a spring without overshoot never passes 1", () => {
  const points = springSamples({ stiffness: 400, damping: 40, mass: 1 }, 600);
  assert.ok(points.every((point) => point <= 1));
});

// A stand-in for the document and one control, enough to drive the listener.
function stage({ reduced = false, inert = false } = {}) {
  const handlers = {};
  const animations = [];
  const control = {
    matches: () => inert,
    contains: (node) => node === control || node === inner,
    animate(keyframes, options) {
      const animation = { keyframes, options, cancelled: false, effect: { getComputedTiming: () => ({ progress: 1 }) } };
      animation.cancel = () => {
        animation.cancelled = true;
      };
      animations.push(animation);
      return animation;
    },
  };
  const inner = { closest: (selector) => (selector === PRESSABLE ? control : null) };
  const outside = { closest: () => null };
  const uninstall = installPressFeedback({
    doc: {
      addEventListener: (type, handler) => {
        handlers[type] = handler;
      },
      removeEventListener: (type) => {
        delete handlers[type];
      },
    },
    reducedMotion: () => reduced,
    springCurve: "linear(0, 1)",
  });
  const fire = (type, event = {}) =>
    handlers[type]({ isPrimary: true, button: 0, pointerId: 1, pointerType: "mouse", clientX: 10, clientY: 10, target: inner, ...event });
  return { animations, fire, handlers, outside, uninstall };
}

test("a mouse press shrinks the control at once and the release springs it back", () => {
  const { animations, fire } = stage();
  fire("pointerdown");
  assert.equal(animations.length, 1);
  assert.deepEqual(animations[0].keyframes.transform, ["scale(1)", `scale(${pressMotion.scale})`]);
  assert.equal(animations[0].options.fill, "forwards");
  assert.equal(animations[0].options.composite, "add");
  fire("pointerup");
  assert.equal(animations[0].cancelled, true);
  assert.deepEqual(animations[1].keyframes.transform, [`scale(${pressMotion.scale})`, "scale(1)"]);
  assert.equal(animations[1].options.easing, "linear(0, 1)");
  assert.equal(animations[1].options.fill, undefined, "nothing holds the control's transform after the release");
});

test("a mouse that slides off the control lets it go", () => {
  const { animations, fire, outside } = stage();
  fire("pointerdown");
  fire("pointermove", { target: outside });
  assert.equal(animations.length, 2);
  fire("pointerup", { target: outside });
  assert.equal(animations.length, 2);
});

test("a touch waits before it presses, and a scroll that starts first calls it off", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { animations, fire } = stage();
  fire("pointerdown", { pointerType: "touch" });
  assert.equal(animations.length, 0);
  fire("pointermove", { pointerType: "touch", clientX: 10 + pressMotion.touchSlopPx + 1 });
  t.mock.timers.tick(pressMotion.touchDelayMs);
  fire("pointerup", { pointerType: "touch" });
  assert.equal(animations.length, 0);
});

test("a held touch presses after the delay and a cancelled one is released", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { animations, fire } = stage();
  fire("pointerdown", { pointerType: "touch" });
  t.mock.timers.tick(pressMotion.touchDelayMs);
  assert.equal(animations.length, 1);
  fire("pointercancel", { pointerType: "touch" });
  assert.equal(animations.length, 2);
});

test("a tap shorter than the touch delay still gets the whole answer", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { animations, fire } = stage();
  fire("pointerdown", { pointerType: "touch" });
  fire("pointerup", { pointerType: "touch" });
  assert.equal(animations.length, 1);
  assert.deepEqual(animations[0].keyframes.transform, ["scale(1)", `scale(${pressMotion.scale})`, "scale(1)"]);
  t.mock.timers.tick(pressMotion.touchDelayMs);
  assert.equal(animations.length, 1, "the waiting press does not start after the tap");
});

test("nothing scales with reduced motion, on a disabled control, or outside a control", () => {
  for (const options of [{ reduced: true }, { inert: true }]) {
    const { animations, fire } = stage(options);
    fire("pointerdown");
    fire("pointerup");
    assert.equal(animations.length, 0);
  }
  const { animations, fire, outside } = stage();
  fire("pointerdown", { target: outside });
  fire("pointerdown", { button: 2 });
  assert.equal(animations.length, 0);
});

test("uninstalling removes every listener", () => {
  const { handlers, uninstall } = stage();
  assert.deepEqual(Object.keys(handlers).sort(), ["pointercancel", "pointerdown", "pointermove", "pointerup"]);
  uninstall();
  assert.deepEqual(Object.keys(handlers), []);
});

test("the listener is installed at boot and the pressable controls exist in the styles", () => {
  assert.match(read("../webapp/src/main.tsx"), /installPressFeedback\(\);/);
  const styles = ["base", "controls", "layout", "feedCarousel", "composer", "auth", "posts", "lists", "spots", "feed", "profile", "settings"]
    .map((name) => read(`../webapp/src/styles/${name}.css`))
    .join("\n");
  for (const selector of PRESSABLE.split(", ")) {
    assert.ok(styles.includes(selector), `${selector} is a class the web app styles`);
  }
});

test("the guidelines carry the press numbers", () => {
  const guidelines = read("../docs/UI_GUIDELINES.md");
  assert.ok(guidelines.includes(`shrinks to ${pressMotion.scale * 100}% under the finger in ${pressMotion.inMs}ms`));
  assert.ok(guidelines.includes(`about ${pressMotion.settleMs}ms`));
  assert.ok(guidelines.includes(`waits ${pressMotion.touchDelayMs}ms`));
  assert.ok(guidelines.includes(`of ${pressMotion.touchSlopPx}px first`));
});
