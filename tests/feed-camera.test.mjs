import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { EASE_MAX_MS, EASE_MIN_MS, FLY_MS, easeOutCubic, pinDistancePx, planFeedCameraMove } = await import(
  "../src/features/map/feed/feedCamera.ts"
);

const PWR = [17.0603, 51.1077];
const plan = (overrides) =>
  planFeedCameraMove({ distancePx: 0, zoomFrom: 16.2, zoomTo: 16.2, screenPx: 390, reducedMotion: false, ...overrides });

test("a pin already in place needs no move", () => {
  assert.deepEqual(plan({ distancePx: 0.4 }), { kind: "none" });
});

test("a neighbouring pin at the same zoom is a short ease", () => {
  const near = plan({ distancePx: 120 });
  assert.equal(near.kind, "ease");
  assert.ok(near.duration >= EASE_MIN_MS && near.duration <= 270, `got ${near.duration}`);
  // Posts a kilometre apart, about three screens at street level, still pan.
  const block = plan({ distancePx: 1200 });
  assert.equal(block.kind, "ease");
  assert.ok(block.duration <= 300, `got ${block.duration}`);
  const edge = plan({ distancePx: 390 * 8 });
  assert.deepEqual(edge, { kind: "ease", duration: EASE_MAX_MS });
});

test("a farther pin takes longer, never past the ease ceiling", () => {
  const a = plan({ distancePx: 100 });
  const b = plan({ distancePx: 2000 });
  assert.ok(b.duration > a.duration);
  assert.ok(b.duration <= EASE_MAX_MS);
});

test("a pin far off screen or a big zoom flies", () => {
  assert.deepEqual(plan({ distancePx: 390 * 9 }), { kind: "fly", duration: FLY_MS });
  assert.deepEqual(plan({ distancePx: 50, zoomFrom: 13 }), { kind: "fly", duration: FLY_MS });
  assert.equal(plan({ distancePx: 50, zoomFrom: 15.6 }).kind, "ease");
});

test("reduced motion jumps", () => {
  assert.deepEqual(plan({ distancePx: 200, reducedMotion: true }), { kind: "jump" });
  assert.deepEqual(plan({ distancePx: 0, zoomFrom: 12, reducedMotion: true }), { kind: "jump" });
});

test("the distance is measured from where the move puts the pin", () => {
  assert.ok(pinDistancePx(PWR, PWR, 16.2, [0, 0]) < 1e-6);
  // The pin must end 100px above the center, so a pin on the center is 100px off.
  assert.ok(Math.abs(pinDistancePx(PWR, PWR, 16.2, [0, -100]) - 100) < 1e-6);
  // 0.001 degrees of longitude at zoom 16.2 is about 110px on a 512px tile grid.
  const east = pinDistancePx(PWR, [PWR[0] + 0.001, PWR[1]], 16.2, [0, 0]);
  assert.ok(east > 100 && east < 120, `got ${east}`);
  // Mercator stretches latitude: at 51 degrees the same step is about 170px.
  const south = pinDistancePx(PWR, [PWR[0], PWR[1] - 0.001], 16.2, [0, 0]);
  assert.ok(south > 160 && south < 180, `got ${south}`);
});

test("the ease starts fast and lands softly", () => {
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.8);
});
