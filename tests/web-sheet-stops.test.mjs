import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { offsetAboveSheet, settleSheetLevel } = await import(
  "../src/features/map/feed/sheetStops.ts"
);

const { FEED_LEVELS } = await import("../src/features/map/feed/sheetStops.ts");

const feed = { hidden: 60, peek: 225, expanded: 422, full: 700 };
const feedLevels = ["hidden", "peek", "expanded", "full"];
const phoneFeed = { peek: 150, full: 844 };
const composer = { peek: 225, expanded: 422, full: 844 };
const composerLevels = ["peek", "expanded", "full"];

test("a slow release snaps to the nearest stop", () => {
  assert.equal(settleSheetLevel(300, 0, feed, feedLevels), "peek");
  assert.equal(settleSheetLevel(340, 0, feed, feedLevels), "expanded");
  assert.equal(settleSheetLevel(80, 0, feed, feedLevels), "hidden");
  assert.equal(settleSheetLevel(600, 0, composer, composerLevels), "expanded");
});

test("a fling goes one stop past the release height", () => {
  assert.equal(settleSheetLevel(230, -900, feed, feedLevels), "expanded");
  assert.equal(settleSheetLevel(200, -900, feed, feedLevels), "peek");
  assert.equal(settleSheetLevel(700, -900, feed, feedLevels), "full");
  assert.equal(settleSheetLevel(400, 900, feed, feedLevels), "peek");
  assert.equal(settleSheetLevel(60, 900, feed, feedLevels), "hidden");
  assert.equal(settleSheetLevel(430, 900, composer, composerLevels), "expanded");
  assert.equal(settleSheetLevel(225, 900, composer, composerLevels), "peek");
});

test("the camera puts a point in the middle of the map above a sheet", () => {
  assert.deepEqual(offsetAboveSheet(422), [0, -211]);
});

test("the phone feed is either the map with cards or the full list", () => {
  assert.deepEqual([...FEED_LEVELS], ["peek", "full"]);
  assert.equal(settleSheetLevel(300, 0, phoneFeed, FEED_LEVELS), "peek");
  assert.equal(settleSheetLevel(600, 0, phoneFeed, FEED_LEVELS), "full");
  assert.equal(settleSheetLevel(200, -900, phoneFeed, FEED_LEVELS), "full");
  assert.equal(settleSheetLevel(800, 900, phoneFeed, FEED_LEVELS), "peek");
});
