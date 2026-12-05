import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  flingEasing,
  isFling,
  releaseVelocity,
  rubberBand,
  rubberBandInverse,
  settleDurationMs,
  settleEasing,
  SHEET_SETTLE_MAX_MS,
  SHEET_SETTLE_MIN_MS,
} = await import(new URL("../webapp/src/features/map/sheetMotionMath.ts", import.meta.url).href);
const { sheetFlingMotion } = await import(new URL("../src/ui/tokens/sheetFlingMotion.ts", import.meta.url).href);
const { springSamples } = await import(new URL("../webapp/src/lib/springEasing.ts", import.meta.url).href);
const { FEED_LEVELS, settleSheetLevel } = await import(
  new URL("../src/features/map/feed/sheetStops.ts", import.meta.url).href
);

const phone = { peek: 170, full: 844 };

test("the release speed comes from the last 80ms of moves, not one noisy move", () => {
  const samples = [
    { y: 600, t: 0 },
    { y: 560, t: 100 },
    { y: 520, t: 140 },
    { y: 480, t: 180 },
  ];
  assert.equal(releaseVelocity(samples), -1000);
  assert.equal(releaseVelocity([{ y: 500, t: 10 }]), 0);
  assert.equal(releaseVelocity([]), 0);
});

test("a stop change takes 180ms for a short move and 260ms across the screen", () => {
  assert.equal(settleDurationMs(0, 674), SHEET_SETTLE_MIN_MS);
  assert.equal(settleDurationMs(674, 674), SHEET_SETTLE_MAX_MS);
  assert.equal(settleDurationMs(-2000, 674), SHEET_SETTLE_MAX_MS);
  assert.equal(settleDurationMs(337, 674), 220);
});

test("the slide uses --bs-ease at rest and starts at the finger's speed after a fling", () => {
  assert.equal(settleEasing(500, 0, 260), "cubic-bezier(0.2, 0, 0, 1)");
  assert.equal(settleEasing(500, -900, 260), "cubic-bezier(0.2, 0, 0, 1)");
  assert.equal(settleEasing(500, 1000, 260), "cubic-bezier(0.2, 0.104, 0, 1)");
  assert.equal(settleEasing(-100, -50000, 200), "cubic-bezier(0.2, 1, 0, 1)");
});

const pointsOf = (easing) => easing.slice("linear(".length, -1).split(", ").map(Number);

test("only a release toward the stop at 300px/s or more is a throw", () => {
  assert.equal(isFling(500, sheetFlingMotion.minVelocity), true);
  assert.equal(isFling(-500, -2000), true);
  assert.equal(isFling(500, sheetFlingMotion.minVelocity - 1), false);
  assert.equal(isFling(500, -2000), false, "a throw away from the stop eases back");
  assert.equal(isFling(0, 2000), false);
});

test("a spring already moving at its release starts at that speed", () => {
  const { spring, settleMs } = sheetFlingMotion;
  const resting = springSamples(spring, settleMs, 32);
  const thrown = springSamples(spring, settleMs, 32, 5);
  assert.equal(resting[0], 0);
  assert.equal(thrown[0], 0);
  const speed = (thrown[1] - resting[1]) / (settleMs / 32 / 1000);
  // The damping takes a part of it within the first step.
  assert.ok(speed > 3 && speed <= 5, `the finger's 5 distances a second go into the first step, got ${speed}`);
});

test("a thrown sheet passes its stop by a few px once, and never more than 12", () => {
  const { passMaxPx } = sheetFlingMotion;
  for (const [distance, velocity] of [
    [674, 800],
    [674, 4500],
    [-300, -3500],
    [120, 3500],
    [60, 2000],
    [20, 9000],
  ]) {
    const points = pointsOf(flingEasing(distance, velocity, passMaxPx));
    assert.equal(points[0], 0);
    assert.equal(points.at(-1), 1);
    const pass = (Math.max(...points) - 1) * Math.abs(distance);
    assert.ok(pass > 0.5 && pass <= passMaxPx + 0.05, `${distance}px at ${velocity}px/s passes by ${pass}px`);
    const crossed = points.findIndex((point) => point > 1);
    assert.ok(points.slice(crossed).every((point) => point >= 0.995), "it does not swing back under its stop");
    assert.ok(Math.abs(points.at(-2) - 1) * Math.abs(distance) < 1.5, "it rests by the end of its time");
  }
});

test("a sheet thrown to its full height stops there", () => {
  const points = pointsOf(flingEasing(674, 4500, 0));
  assert.ok(points.every((point) => point <= 1));
  assert.equal(points.at(-1), 1);
});

test("under its lowest stop the sheet follows the finger less and less", () => {
  const { reachPx } = sheetFlingMotion.rubber;
  assert.equal(rubberBand(0), 0);
  assert.equal(rubberBand(-40), 0);
  const steps = [20, 60, 150, 400, 2000].map(rubberBand);
  for (let index = 1; index < steps.length; index += 1) assert.ok(steps[index] > steps[index - 1]);
  assert.ok(steps[0] < 20 && steps[0] > 6, `a 20px pull moves the sheet ${steps[0]}px`);
  assert.ok(steps.at(-1) < reachPx, "it never reaches the end of its pull");
});

test("a sheet caught under its stop is held where it is", () => {
  for (const over of [5, 40, 180]) {
    assert.ok(Math.abs(rubberBandInverse(rubberBand(over)) - over) < 0.001);
  }
  assert.equal(rubberBandInverse(0), 0);
  assert.ok(Number.isFinite(rubberBandInverse(500)));
});

test("the sheet uses the throw's spring, and only where linear() exists", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const motion = read("../webapp/src/features/map/sheetMotion.ts");
  assert.match(motion, /const thrown = isFling\(distance, velocity\) && supportsLinearEasing\(\);/);
  assert.match(motion, /flingEasing\(distance, velocity, next < full \? sheetFlingMotion\.passMaxPx : 0\)/);
  const drag = read("../webapp/src/features/map/useFeedSheet.ts");
  assert.match(drag, /return at < peek \? peek - rubberBand\(peek - at\) : Math\.min\(full, at\);/);
  assert.match(drag, /startAt: shown < peek \? peek - rubberBandInverse\(peek - shown\) : shown,/);
  const guidelines = read("../docs/UI_GUIDELINES.md");
  const { minVelocity, settleMs, passMaxPx, rubber } = sheetFlingMotion;
  assert.ok(guidelines.includes(`at ${minVelocity}px/s or more toward its stop`));
  assert.ok(guidelines.includes(`for ${settleMs}ms and passes its stop by a few px, ${passMaxPx}px at most, once`));
  assert.ok(guidelines.includes(`never ${rubber.reachPx}px`));
});

test("the stop is chosen from the release height and speed", () => {
  const drag = (ys) => releaseVelocity(ys.map((y, index) => ({ y, t: index * 16 })));
  const flingUp = drag([680, 650, 610, 560, 500]);
  assert.equal(settleSheetLevel(300, flingUp, phone, FEED_LEVELS), "full");
  const slowUp = drag([680, 678, 676, 674]);
  assert.equal(settleSheetLevel(300, slowUp, phone, FEED_LEVELS), "peek");
  assert.equal(settleSheetLevel(600, slowUp, phone, FEED_LEVELS), "full");
  const flingDown = drag([100, 150, 210, 280]);
  assert.equal(settleSheetLevel(700, flingDown, phone, FEED_LEVELS), "peek");
});
