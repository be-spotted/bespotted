import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { CITY_VIEW_SPAN_METERS, cityMinZoom } = await import("../src/features/map/cityZoom.ts");

const shorterSideMeters = (width, height, zoom, latitude) =>
  (40_075_016.686 * Math.cos((latitude * Math.PI) / 180) * Math.min(width, height)) / (512 * 2 ** zoom);

test("the farthest zoom still shows one city across the shorter side", () => {
  for (const [width, height] of [[390, 844], [1440, 900], [2560, 1440]]) {
    const zoom = cityMinZoom(width, height, 51.1);
    assert.ok(Math.abs(shorterSideMeters(width, height, zoom, 51.1) - CITY_VIEW_SPAN_METERS) < 1);
  }
});

test("a phone may zoom out further than a desktop window", () => {
  const phone = cityMinZoom(390, 844);
  const desktop = cityMinZoom(1440, 900);
  assert.ok(phone > 9 && phone < 10, `phone ${phone}`);
  assert.ok(desktop > 10 && desktop < 11, `desktop ${desktop}`);
});

test("a map without a size has no limit yet", () => {
  assert.equal(cityMinZoom(0, 0), 0);
  assert.equal(cityMinZoom(Number.NaN, 500), 0);
});
