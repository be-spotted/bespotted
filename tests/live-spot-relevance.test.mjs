import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { liveChangeMatters } = await import("../src/features/map/feed/liveSpotRelevance.ts");

const WROCLAW = [17.0617, 51.1079];

test("a change inside the shown area matters, one far away does not", () => {
  const area = { anchor: WROCLAW, radiusKm: 3 };
  assert.equal(liveChangeMatters([[51.11, 17.06]], area), true);
  assert.equal(liveChangeMatters([[52.23, 21.01]], area), false);
  assert.equal(liveChangeMatters([[52.23, 21.01], [51.12, 17.03]], area), true);
});

test("without a radius the server's 80 km applies", () => {
  const nearby = { anchor: WROCLAW, radiusKm: null };
  assert.equal(liveChangeMatters([[51.5, 17.5]], nearby), true);
  assert.equal(liveChangeMatters([[50.06, 19.94]], nearby), false);
});

test("a list with no place takes any change, and no change is nothing", () => {
  const following = { anchor: null, radiusKm: null };
  assert.equal(liveChangeMatters([[50.06, 19.94]], following), true);
  assert.equal(liveChangeMatters([], following), false);
});
