import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

import { CARD_GUTTER, CARD_PEEK, cardIndexAfterChange, cardIndexAt, cardIndexOnRelease, cardRowLayout } from "../src/features/map/feed/cardRowLayout.ts";
import { feedPhotoBox } from "../src/features/map/feed/feedPhotoBox.ts";
import { forgetTap, isSecondTap, rememberTap, DOUBLE_TAP_MS } from "../src/features/spots/postDoubleTap.ts";
const { pillTopics } = await import("../src/features/spots/pillTopics.ts");

test("the card in view sits on the gutter and 40px of the next card peeks in", () => {
  const { cardWidth, interval, offsets } = cardRowLayout(390, 5);
  assert.equal(390 - CARD_GUTTER - cardWidth - 8, CARD_PEEK);
  assert.deepEqual(offsets.slice(0, 3), [0, interval, interval * 2]);
  const content = CARD_GUTTER * 2 + 5 * cardWidth + 4 * 8;
  assert.equal(offsets.at(-1), content - 390, "the last card lines up with the right gutter");
  assert.ok(offsets.at(-2) < offsets.at(-1));
});

test("one post is one full-width card and a wide screen keeps a phone-wide card", () => {
  assert.equal(cardRowLayout(390, 1).cardWidth, 390 - 32);
  assert.deepEqual(cardRowLayout(390, 1).offsets, [0]);
  assert.equal(cardRowLayout(900, 4).cardWidth, 420);
});

test("the row stops on the next card in the direction of a fling, else the nearest", () => {
  const { offsets, interval } = cardRowLayout(390, 5);
  assert.equal(cardIndexAt(offsets, interval * 0.4), 0);
  assert.equal(cardIndexAt(offsets, interval * 0.6), 1);
  assert.equal(cardIndexOnRelease(offsets, 0, 30, true), 1);
  assert.equal(cardIndexOnRelease(offsets, interval, interval - 30, true), 0);
  assert.equal(cardIndexOnRelease(offsets, 0, 30, false), 0);
  assert.equal(cardIndexOnRelease(offsets, offsets.at(-1), offsets.at(-1) + 5, true), 4);
});

test("a changed list keeps the card's post in view, else the nearest card", () => {
  assert.equal(cardIndexAfterChange(["n", "a", "b"], "b", 1), 2);
  assert.equal(cardIndexAfterChange(["a", "c"], "b", 3), 1);
  assert.equal(cardIndexAfterChange([], "b", 3), 0);
});

test("a feed photo fills the column and is cut at 300 tall", () => {
  assert.deepEqual(feedPhotoBox(306, { width: 4000, height: 3000 }), { width: 306, height: 230 });
  assert.deepEqual(feedPhotoBox(306, { width: 1000, height: 2000 }), { width: 306, height: 300 });
  assert.deepEqual(feedPhotoBox(306, null), { width: 306, height: 172 });
});

test("a second tap on the same post soon after and close by is a double tap", () => {
  forgetTap();
  rememberTap("a", "row", { at: 1000, x: 10, y: 10 });
  assert.equal(isSecondTap("a", { at: 1000 + DOUBLE_TAP_MS, x: 20, y: 20 }, ["row", "post"]), true);
  assert.equal(isSecondTap("a", { at: 1001 + DOUBLE_TAP_MS, x: 20, y: 20 }, ["row"]), false);
  assert.equal(isSecondTap("b", { at: 1010, x: 10, y: 10 }, ["row"]), false);
  assert.equal(isSecondTap("a", { at: 1010, x: 80, y: 10 }, ["row"]), false);
  assert.equal(isSecondTap("a", { at: 1010, x: 10, y: 10 }, ["post"]), false);
  forgetTap();
  assert.equal(isSecondTap("a", { at: 1010, x: 10, y: 10 }, ["row"]), false);
});

test("a row shows tags only for featured topics its text does not link", () => {
  const rank = new Map([["sport", 0], ["muzyka", 1]]);
  const spot = { caption: "Gramy #sport", topicList: ["sport", "muzyka", "inne"] };
  assert.deepEqual(pillTopics(spot, null, rank), ["muzyka"]);
  assert.deepEqual(pillTopics(spot, "inne", rank), ["muzyka", "inne"]);
  assert.deepEqual(pillTopics(spot, null, rank, true), ["muzyka", "inne"]);
});

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the card row scrolls on the UI thread, snaps per card and glides in once", () => {
  const row = read("src/features/map/view/FeedCardRow.tsx");
  assert.match(row, /useAnimatedScrollHandler\(/);
  assert.match(row, /snapToOffsets=\{offsets\}/);
  assert.match(row, /disableIntervalMomentum/);
  assert.match(row, /let enteredThisRun = false;/);
  assert.match(row, /if \(enteredThisRun \|\| covered \|\| !spots\.length\) return;/);
  assert.match(row, /useSharedValue\(enteredThisRun \|\| reduced \? 1 : 0\)/);
  assert.match(row, /onEndDrag: \(event\) => \{\s*runOnJS\(onEndDrag\)/);
  const card = read("src/features/map/view/FeedCard.tsx");
  assert.match(card, /const share = depth \? Math\.min\(1, Math\.abs\(scrollX\.value - offset\) \/ interval\) : 0;/);
  assert.match(card, /flexWrap: "wrap", overflow: "hidden"/);
});

test("the feed section shows the card row, its placeholder or its empty state", () => {
  const section = read("src/features/map/view/FeedSection.tsx");
  assert.match(section, /mapCameraApi\(camera\)\.focusSpot\(spot, \{/);
  assert.match(section, /covered=\{covered \|\| !mapState\}/);
  assert.match(section, /<CardRowPlaceholder/);
  assert.match(section, /<FeedLoadError inline/);
  assert.match(section, /<FeedEmpty inline ctx=\{listCtx\} \/>/);
  assert.doesNotMatch(section + read("src/features/map/view/FeedList.tsx") + read("src/features/map/view/FeedSpotItem.tsx"), /react-native-paper/);
});

test("the list loads with a skeleton, says why it is empty and ends clear of the pill", () => {
  const list = read("src/features/map/view/FeedList.tsx");
  assert.match(list, /if \(loading\) return <PostSkeleton/);
  assert.match(list, /if \(failed\) return <FeedLoadError/);
  assert.match(list, /showEndNote=\{paged && !hasMoreSpots && !empty\}/);
  const states = read("src/features/map/view/FeedListStates.tsx");
  assert.match(states, /LIST_EMPTY_COPY\[ctx\.language\]\.showNearby/);
  assert.match(states, /ctx\.readOnlyGuest\s*\? undefined/);
});
