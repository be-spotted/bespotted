import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { FEED_LEVELS, FEED_PEEK_HEIGHT, phoneFeedStops, settleSheetLevel } = await import("../src/features/map/feed/sheetStops.ts");

test("the phone sheet has two stops: the card row over the safe area, and the whole window", () => {
  assert.equal(FEED_PEEK_HEIGHT, 170);
  assert.deepEqual(phoneFeedStops(844, 34), { peek: 204, full: 844 });
  assert.deepEqual(phoneFeedStops(150, 34), { peek: 150, full: 150 });
});

const stops = { peek: 204, full: 788 };

test("a fling opens or closes the list from anywhere", () => {
  assert.equal(settleSheetLevel(210, -700, stops, FEED_LEVELS), "full");
  assert.equal(settleSheetLevel(780, 700, stops, FEED_LEVELS), "peek");
});

test("a slow release goes to the nearer state, the map on a tie", () => {
  assert.equal(settleSheetLevel(300, 0, stops, FEED_LEVELS), "peek");
  assert.equal(settleSheetLevel(700, 100, stops, FEED_LEVELS), "full");
  assert.equal(settleSheetLevel(496, 0, stops, FEED_LEVELS), "peek");
});
