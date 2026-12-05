import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { thanksMotion } = await import(new URL("../src/ui/tokens/thanksMotion.ts", import.meta.url).href);
const { springSamples } = await import(new URL("../webapp/src/lib/springEasing.ts", import.meta.url).href);
// By URL, so the app's type check does not follow it into the web app.
const { playThanks } = await import(new URL("../webapp/src/features/spots/actions/playThanks.ts", import.meta.url).href);

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("the heart passes its size once, by about 6%, and ends at rest", () => {
  const points = springSamples(thanksMotion.spring, thanksMotion.settleMs);
  const overshoot = (Math.max(...points) - 1) * (1 - thanksMotion.fromScale);
  assert.ok(overshoot > 0.045 && overshoot < 0.075, `the heart overshoots by ${overshoot}`);
  assert.ok(Math.abs(points.at(-2) - 1) < 0.02);
});

// Enough of a browser to play a thanks on a stand-in icon slot.
function stage(t, { reduced = false } = {}) {
  const animated = (name) => {
    const el = { name, animations: [], children: [], style: { setProperty: (key, value) => (el.style[key] = value) } };
    el.animate = (keyframes, options) => {
      const animation = { keyframes, options };
      el.animations.push(animation);
      return animation;
    };
    el.appendChild = (child) => el.children.push(child);
    el.remove = () => (el.removed = true);
    return el;
  };
  const globals = {
    window: { matchMedia: () => ({ matches: reduced }) },
    document: { createElement: () => animated("spark") },
  };
  const before = Object.fromEntries(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  t.after(() => {
    for (const [key, descriptor] of Object.entries(before)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const heart = animated("heart");
  const icon = animated("icon");
  icon.firstElementChild = heart;
  playThanks(icon);
  return { heart, icon };
}

test("the heart comes in on the spring and nothing holds it after", (t) => {
  const { heart } = stage(t);
  const [pop] = heart.animations;
  assert.deepEqual(pop.keyframes.transform, [`scale(${thanksMotion.fromScale})`, "scale(1)"]);
  assert.equal(pop.options.duration, thanksMotion.settleMs);
  assert.equal(pop.options.fill, undefined);
});

test("the sparks leave evenly, none straight up or sideways, and take themselves away", (t) => {
  const { icon } = stage(t);
  const { count, fromPx, toPx, ms, sizePx } = thanksMotion.sparks;
  assert.equal(icon.children.length, count);
  const ends = icon.children.map((spark) => {
    assert.equal(spark.className, "thanks-spark");
    assert.equal(spark.style["--spark-size"], `${sizePx}px`);
    const [flight] = spark.animations;
    assert.equal(flight.options.duration, ms);
    assert.deepEqual(flight.keyframes.opacity, [1, 0]);
    const [from, to] = flight.keyframes.transform.map((value) => value.match(/-?[\d.]+(?=px)/g).map(Number));
    assert.ok(Math.abs(Math.hypot(...from) - fromPx) < 0.02);
    assert.ok(Math.abs(Math.hypot(...to) - toPx) < 0.02);
    assert.ok(Math.abs(to[0]) > 1 && Math.abs(to[1]) > 1, "no spark flies along an axis");
    flight.onfinish();
    assert.equal(spark.removed, true);
    return to;
  });
  const sum = ends.reduce(([x, y], [dx, dy]) => [x + dx, y + dy], [0, 0]);
  assert.ok(Math.hypot(...sum) < 0.1, "the sparks balance around the heart");
});

test("nothing plays with reduced motion", (t) => {
  const { heart, icon } = stage(t, { reduced: true });
  assert.equal(heart.animations.length, 0);
  assert.equal(icon.children.length, 0);
});

test("only a thanks that turns on is answered, and the author's count has no motion", () => {
  const like = read("../webapp/src/features/spots/actions/LikeButton.tsx");
  assert.match(like, /const icon = liked && !wasLiked\.current \? button\.current\?\.querySelector<HTMLElement>\("\.post-action-icon"\) : null;/);
  assert.match(like, /wasLiked\.current = liked;\s+if \(icon\) playThanks\(icon\);/);
  assert.match(like, /buttonRef=\{button\}/);
  const styles = read("../webapp/src/styles/posts.css");
  assert.match(styles, /\.thanks-spark \{[^}]*background: var\(--bs-like\);[^}]*opacity: 0;/);
});

test("the guidelines carry the thanks numbers", () => {
  const guidelines = read("../docs/UI_GUIDELINES.md");
  const { fromScale, settleMs, sparks } = thanksMotion;
  assert.ok(guidelines.includes(`comes in from ${fromScale * 100}% on a spring in about ${settleMs}ms`));
  assert.ok(guidelines.includes(`${sparks.count} sparks of ${sparks.sizePx}px in \`--bs-like\` leave it evenly and fade in ${sparks.ms}ms`));
});
