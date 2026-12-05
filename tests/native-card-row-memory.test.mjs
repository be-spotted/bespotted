import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { mapPlaceChoice } = await import("../src/features/map/feed/mapPlaceChoice.ts");
const { rowReturn } = await import("../src/features/map/navigation/phoneState.ts");

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const camera = { center: [17.06, 51.11], zoom: 15, bearing: 0, pitch: 0 };

test("a place picked on purpose while the row was covered wins over its memory", () => {
  const spots = [{ id: "a", longitude: 17, latitude: 51 }];
  const memory = { feed: "nearby:false:0", cardId: "a", cardAt: [17, 51], camera, placeToken: mapPlaceChoice.token() };
  assert.deepEqual(rowReturn(memory, { feed: memory.feed, placeToken: mapPlaceChoice.token(), spots }), { cardId: "a", camera });
  mapPlaceChoice.chose();
  assert.equal(rowReturn(memory, { feed: memory.feed, placeToken: mapPlaceChoice.token(), spots }), null);
});

test("the card row remembers the map state under a cover and puts it back", () => {
  const hook = source("src/features/map/feed/useCardRowMemory.ts");
  assert.match(hook, /placeToken: mapPlaceChoice\.token\(\),/);
  assert.match(hook, /rowReturn\(saved, \{ feed: rowFeed, placeToken: mapPlaceChoice\.token\(\), spots: list \}\)/);
  const row = source("src/features/map/view/FeedCardRow.tsx");
  assert.match(row, /useCardRowMemory\(\{ covered, feed: restartKey, spots, inView: inViewRef, restore: restoreRow \}\)/);
  assert.match(row, /if \(camera && !restsAt\(camera\)\) latest\.current\.onRestoreCamera\?\.\(camera\);/);
  assert.match(source("src/features/map/view/FeedSection.tsx"), /mapCameraApi\(camera\)\.jumpTo\(next\)/);
});

test("search picks, show on map and a feed name count as a new place", () => {
  assert.match(source("src/features/map/search/useMapSearchSelection.ts"), /mapPlaceChoice\.chose\(\);/);
  assert.match(source("src/features/map/useShowPlaceOnMap.ts"), /mapPlaceChoice\.chose\(\);/);
  assert.match(source("src/features/map/postDetail/useShowSpotOnMap.ts"), /mapPlaceChoice\.chose\(\);/);
  assert.match(source("src/features/map/view/FeedSection.tsx"), /const choose = \(chipId: string\) => \{\s*mapPlaceChoice\.chose\(\);/);
});

test("a place group's header sits in the list's top row, with no area label", () => {
  const section = source("src/features/map/view/FeedSection.tsx");
  assert.match(section, /\{spotGroup \? \(\s*<SpotGroupHeader ctx=\{\{ \.\.\.ctx, spotGroup \}\} topRow \/>/);
  assert.match(section, /<SpotGroupFeed ctx=\{\{ \.\.\.ctx, spotGroup \}\} width=\{width\} header=\{false\} \/>/);
});

test("a row names the post in its time left; a failed refresh gets no toast", () => {
  assert.match(source("src/features/map/view/FeedSpotDetails.tsx"), /postGoneLabel\(spot\.expiresAt, ctx\.language, now\)/);
  const screen = source("src/features/map/MapScreen.tsx");
  assert.match(screen, /if \(message && !FEED_LOAD_FAILED\.has\(message\)\) showToast\(message\);/);
});
