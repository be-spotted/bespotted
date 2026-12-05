import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { settingsPageAfterRestart, settingsReturn } = await import("../src/features/map/settings/settingsReturn.ts");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// I07
test("a screen started again in the same run comes back to the camera it rested at", () => {
  const store = read("src/features/map/view/startCameraStore.ts");
  assert.match(store, /if \(lastRest\) \{\s*const start: StartCamera = \{ source: "last-camera", \.\.\.lastRest \};\s*return Promise\.resolve\(\{ \.\.\.start, feedArea: startFeedArea\(start, input\.size\) \}\);/);
  assert.match(read("src/features/map/view/useStartCamera.ts"), /const settled = mapView\.getRest\(\);\s*if \(settled\) rememberRest\(/);
});

test("Settings opens again only right after a new font size started the screen again", () => {
  const left = { page: "privacy", fontScale: 1 };
  assert.equal(settingsPageAfterRestart(left, 1.15, 300), "privacy");
  assert.equal(settingsPageAfterRestart(left, 1, 300), null, "a sign-out keeps the font size");
  assert.equal(settingsPageAfterRestart(left, 1.15, 60_000), null);
  assert.equal(settingsPageAfterRestart(null, 1.15, 300), null);
  settingsReturn.keep(left);
  assert.deepEqual(settingsReturn.left(), left);
  settingsReturn.keep(null);
  assert.equal(settingsReturn.left(), null);
  assert.match(read("src/features/map/MapScreen.tsx"), /useSettingsPage\(settingsOpen, setSettingsOpen\)/);
});

// I08
test("after a feed switch the camera waits for the feed's own list", () => {
  const row = read("src/features/map/view/FeedCardRow.tsx");
  assert.match(row, /show\(0, latest\.current\.listReady\);/);
  assert.match(row, /if \(listReady && Date\.now\(\) < followUntil\.current\) show\(0, true\);/);
  assert.match(read("src/features/map/view/FeedSection.tsx"), /const cardsReady = useDeferredValue\(ctx\.feedListReady\);/);
  assert.match(read("src/features/map/view/sectionFields.ts"), /feedListReady: "value",/);
});

// I10
test("the list's line is the web's 49dp and the handle sits at the top edge, over a place too", () => {
  const section = read("src/features/map/view/FeedSection.tsx");
  assert.match(section, /const LIST_LINE = FEED_SWITCHER_HEIGHT \+ space\[1\] \+ 1;/);
  assert.match(section, /const handleStyle = useAnimatedStyle\(\(\) => \(\{ transform: \[\{ translateY: -LIST_TOP_ROW \* listShown\.value \}\] \}\)\);/);
  assert.match(section, /const HANDLE = \{ width: 38, height: 4, top: 5 \} as const;/);
  assert.match(read("webapp/src/styles/feed.css"), /\.feed-handle \{\s*width: 38px;\s*height: 4px;/);
  assert.match(read("src/features/map/view/SpotGroupFeed.tsx"), /paddingTop: topRow \? TOP_ROW_PADDING : 0,/);
});

test("a line closes the last row, as the web's divider after every row", () => {
  assert.match(read("src/features/map/view/FeedList.tsx"), /borderTopWidth: empty \? 0 : 1, borderTopColor: colors\.border/);
});

// I11
test("the search panel has no busy state React Native would keep for good", () => {
  assert.doesNotMatch(read("src/features/map/search/SearchPanel.tsx"), /accessibilityState/);
});
