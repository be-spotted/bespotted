import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { POLAND_BOUNDS, countryCamera } = await import("../src/features/map/countryCamera.ts");

const mercatorY = (latitude) => Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360));
const pixelSpan = (zoom) => {
  const world = 512 * 2 ** zoom;
  const { west, south, east, north } = POLAND_BOUNDS;
  return {
    width: ((east - west) / 360) * world,
    height: ((mercatorY(north) - mercatorY(south)) / (2 * Math.PI)) * world,
  };
};

test("all of Poland fits a phone and a desktop window at the farthest zoom", () => {
  for (const [width, height] of [[390, 844], [1280, 800], [2560, 1080], [360, 640]]) {
    const { minZoom } = countryCamera(width, height);
    const span = pixelSpan(minZoom);
    assert.ok(span.width <= width && span.height <= height, `${width}x${height}`);
    assert.ok(span.width >= width - 30 || span.height >= height - 30, `${width}x${height} fills one side`);
  }
});

test("the pan limit holds the whole view at the farthest zoom and Poland with a margin", () => {
  for (const [width, height] of [[390, 844], [1280, 800], [3440, 1440]]) {
    const { minZoom, maxBounds } = countryCamera(width, height);
    const [[west, south], [east, north]] = maxBounds;
    const world = 512 * 2 ** minZoom;
    assert.ok(((east - west) / 360) * world >= width - 0.5);
    assert.ok(((mercatorY(north) - mercatorY(south)) / (2 * Math.PI)) * world >= height - 0.5);
    assert.ok(west < POLAND_BOUNDS.west - 1 && east > POLAND_BOUNDS.east + 1);
    assert.ok(south < POLAND_BOUNDS.south - 0.5 && north > POLAND_BOUNDS.north + 0.5);
  }
});

test("a map without a size has no limit yet", () => {
  assert.equal(countryCamera(0, 0), null);
  assert.equal(countryCamera(Number.NaN, 500), null);
});

test("the farthest view keeps Poland inside the box the floating controls leave free", () => {
  const insets = { top: 72, right: 84, bottom: 182, left: 12 };
  const [width, height] = [390, 844];
  const { minZoom, maxBounds } = countryCamera(width, height, insets);
  const span = pixelSpan(minZoom);
  assert.ok(span.width <= width - insets.left - insets.right + 0.5);
  assert.ok(span.height <= height - insets.top - insets.bottom + 0.5);
  // The view that centres Poland in the free box is one the pan limit allows.
  const world = 512 * 2 ** minZoom;
  const [[west], [east]] = maxBounds;
  const poland = (POLAND_BOUNDS.west + POLAND_BOUNDS.east) / 2;
  const center = poland - (((insets.left - insets.right) / 2) / world) * 360;
  const half = (width / world) * 180;
  assert.ok(west <= center - half + 1e-9 && east >= center + half - 1e-9);
});
