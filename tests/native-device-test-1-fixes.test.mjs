import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { FEED_PEEK_HEIGHT, peekGrowthForFontScale, phoneFeedStops } = await import("../src/features/map/feed/sheetStops.ts");
const { formatDistance } = await import("../src/features/map/spotFormatters.ts");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Device test 1 (2026-11-21), the native list and the map under it.

test("F10/F21: only the sheet's own views and the map buttons follow the sheet each frame", () => {
  // Device test 2: hiding the map under the full list and the list under the
  // card row (PR 726) measured slower on the debuggable test build and was
  // reverted. On the profileable build (2026-11-23, an event every 8 ms) the
  // same hiding, as an opacity that changes only at a stop, is a little
  // faster, so each layer has one style of its own and no wrapper.
  assert.doesNotMatch(read("src/features/map/view/MapScreenView.tsx"), /MapUnderLayers/);
  assert.match(read("src/features/map/view/MapScreenView.tsx"), /opacity: !placing && feedShown\.value >= listTop \? 0 : 1/);
  const section = read("src/features/map/view/FeedSection.tsx");
  assert.doesNotMatch(section, /listStyle/);
  assert.match(section, /opacity: feedShown\.value > feedStops\.peek && stale\.value < 1 \? 1 : 0/);
  assert.equal(section.match(/useAnimatedStyle\(/g)?.length, 6);
});

test("F10: list rows round their pictures instead of clipping them with a radius", () => {
  const media = read("src/features/map/view/FeedSpotMedia.tsx");
  assert.match(media, /const photoFrame = \{ marginTop: space\[3\], borderRadius: radius\.lg, borderWidth: 1 \} as const;/);
  assert.match(media, /corner=\{PHOTO_CORNER\}/);
  const reply = read("src/features/map/view/TopReplyPreview.tsx");
  assert.doesNotMatch(reply, /overflow: "hidden"/);
  assert.match(read("src/features/map/view/FeedPicture.tsx"), /style=\{\{ width, height, borderRadius: corner \}\}/);
});

test("F10: avatars stay in the memory cache while rows scroll in and out", () => {
  assert.match(read("src/ui/lists/Avatar.tsx"), /cachePolicy="memory-disk"/);
});

test("F13: the card row grows with the system font scale", () => {
  assert.equal(peekGrowthForFontScale(1), 0);
  assert.equal(peekGrowthForFontScale(0.85), 0);
  assert.equal(peekGrowthForFontScale(1.3), 23);
  assert.equal(phoneFeedStops(800, 24).peek, FEED_PEEK_HEIGHT + 24);
  assert.equal(phoneFeedStops(800, 24, 1.3).peek, FEED_PEEK_HEIGHT + 23 + 24);
  assert.match(read("src/features/map/feed/useFeedSheet.ts"), /phoneFeedStops\(windowHeight, bottomUiInset, fontScale\)/);
  assert.match(read("src/features/map/view/FeedCard.tsx"), /Math\.ceil\(META_LINE \* useWindowDimensions\(\)\.fontScale\)/);
});

test("F16: the photo in view is decoded at its own size", () => {
  const viewer = read("src/ui/overlays/PhotoViewer.tsx");
  assert.match(viewer, /allowDownscaling=\{!full\}/);
  assert.match(viewer, /full=\{page === index\}/);
});

test("F18: the account menu is the shared menu under the avatar, as .account-menu is", () => {
  const menu = read("src/features/map/view/AccountMenu.tsx");
  assert.match(menu, /<WindowMenu\s+anchor=\{anchor\}/);
  assert.match(menu, /onPress: \(\) => onPick\(row\.key\)/);
  assert.doesNotMatch(menu, /<Sheet\b|ListRow/);
});

test("F19: #tags on a post are plain accent text, no chip or icon", () => {
  const pills = read("src/features/map/view/SpotTopicPills.tsx");
  assert.doesNotMatch(pills, /react-native-paper|topicIconFor|ScrollView|borderWidth/);
  assert.match(pills, /color: colors\.accent, fontWeight: active \? "700" : "400"/);
});

test("F19: one distance format with the reader's decimal mark", () => {
  assert.equal(formatDistance(0.25, "pl"), "250 m");
  assert.equal(formatDistance(1, "pl"), "1,0 km");
  assert.equal(formatDistance(2.14, "en"), "2.1 km");
});
