import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { bearingDegrees, isDotVisible, locateArrowAngle, visibleMapMiddle } = await import("../src/features/map/location/locateArrow.ts");
const { locateArrow } = await import("../src/features/map/location/locateArrowStore.ts");
const { coordinateAtScreenPoint, screenPointOf } = await import("../src/features/map/spotNotePlacement.ts");

const WROCLAW = [17.06, 51.11];
const near = (actual, expected, tolerance = 0.5) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
const nearAngle = (actual, expected, tolerance) => {
  const diff = Math.abs(actual - expected) % 360;
  near(Math.min(diff, 360 - diff), 0, tolerance);
};

test("the arrow points up at a person north of the middle on a north-up map", () => {
  near(locateArrowAngle(WROCLAW, [17.06, 51.3], 0), 0);
});

test("a map turned by 90 degrees turns the arrow back by 90", () => {
  near(locateArrowAngle(WROCLAW, [17.06, 51.3], 90), 270);
  nearAngle(locateArrowAngle(WROCLAW, [17.4, 51.11], 90), 0, 1);
});

test("a person south-west points the arrow down and left", () => {
  const angle = locateArrowAngle(WROCLAW, [16.8, 50.95], 0);
  assert.ok(angle > 180 && angle < 270, `south-west is ${angle}`);
  near(bearingDegrees([0, 0], [-1, -1]), 225, 0.1);
});

test("the bearing stays a finite angle across the antimeridian and at the poles", () => {
  for (const [from, to] of [
    [[179.9, 10], [-179.9, 10]],
    [[-179.9, -10], [179.9, -10]],
    [[0, 90], [10, 0]],
    [[0, 0], [0, 0]],
  ]) {
    const angle = locateArrowAngle(from, to, 45);
    assert.ok(Number.isFinite(angle) && angle >= 0 && angle < 360, `${from} -> ${to} gave ${angle}`);
  }
  near(bearingDegrees([179.9, 10], [-179.9, 10]), 90, 0.1);
});

test("a dot shows while any of it is on the map above the cards", () => {
  const view = { width: 400, height: 800, top: 0, right: 0, bottom: 200, left: 0 };
  assert.equal(isDotVisible({ x: 200, y: 300 }, view, 14), true);
  assert.equal(isDotVisible({ x: -10, y: 300 }, view, 14), true);
  assert.equal(isDotVisible({ x: -20, y: 300 }, view, 14), false);
  assert.equal(isDotVisible({ x: 200, y: 610 }, view, 14), true);
  assert.equal(isDotVisible({ x: 200, y: 700 }, view, 14), false);
  assert.equal(isDotVisible({ x: 200, y: -500 }, view, 14), false);
  assert.deepEqual(visibleMapMiddle(view), { x: 200, y: 300 });
});

test("the coordinate under a screen point turns screenPointOf around", () => {
  const camera = { center: WROCLAW, zoom: 14, bearing: 33 };
  const size = { width: 400, height: 800 };
  const coordinate = coordinateAtScreenPoint({ x: 120, y: 260 }, camera, size);
  const back = screenPointOf(coordinate, camera, size);
  near(back.x, 120, 0.01);
  near(back.y, 260, 0.01);
  assert.deepEqual(coordinateAtScreenPoint({ x: 200, y: 400 }, camera, size).map((value) => Number(value.toFixed(6))), WROCLAW);
});

test("the store tells the button only when the arrow shows or goes, and skips tiny turns", () => {
  let flips = 0;
  const angles = [];
  const stopAway = locateArrow.subscribeAway(() => flips++);
  const stopAngle = locateArrow.subscribeAngle((angle) => angles.push(angle));
  locateArrow.set(null);
  locateArrow.set(10);
  locateArrow.set(10.4);
  locateArrow.set(12);
  locateArrow.set(359.5);
  locateArrow.set(null);
  stopAway();
  stopAngle();
  assert.equal(flips, 2);
  assert.deepEqual(angles, [10, 12, 359.5]);
  assert.equal(locateArrow.isAway(), false);
});
