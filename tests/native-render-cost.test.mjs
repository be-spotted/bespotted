import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { createFeedVideoGate } = await import("../src/features/map/feed/feedVideoGate.ts");
const { withExtras } = await import("../src/features/map/screen/withExtras.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Stable 120 Hz (2026-11-23): a tap rendered about 1,200 components.

test("the map and the feed render only for what they draw", () => {
  const view = read("src/features/map/view/MapScreenView.tsx");
  assert.match(view, /const MapLayer = React\.memo\(MapLayerSection\);/);
  assert.match(view, /useSectionContext<[^;]+>\(ctx, FEED_SECTION_FIELDS, \{ frozen: postOpen \|\| ctx\.placing \}\);/);
  assert.match(view, /useSectionContext<[^;]+>\(ctx, MAP_STATUS_FIELDS, \{ frozen: postOpen \}\);/);
  assert.match(view, /useSectionContext<[^;]+>\(ctx, TOP_BAR_FIELDS\);/);
  assert.match(view, /useSectionContext<[^;]+>\(ctx, SEARCH_FIELDS\);/);
  for (const memo of ["MapStatus = React.memo(MapStatusSection)", "TopBar = React.memo(ShellTopBar)", "Search = React.memo(SearchSection)"]) assert.ok(view.includes(memo), memo);
  assert.match(view, /MAP_LAYER_FIELDS, \{ frozen: postOpen, /);
  assert.match(view, /<Feed ctx=\{feedCtx\} minute=\{minute\} \/>/);
  const hook = read("src/features/map/view/useSectionContext.ts");
  assert.match(hook, /useInsertionEffect\(\(\) => \{\s+latest\.current = source;/);
});

test("a function a section calls while it renders is a value, never a stable handler", () => {
  const fields = read("src/features/map/view/sectionFields.ts");
  for (const name of ["formatEventTag", "formatExpiresAt", "formatFeedDistance", "formatFeedTimestamp", "makeFeedDrag", "loadMapSpotCards"]) {
    assert.match(fields, new RegExp(`  ${name}: "value",`));
  }
  assert.doesNotMatch(fields, /  format\w+: "handler"/);
});

test("a covered list pauses its videos through the gate, so no row renders", () => {
  const gate = createFeedVideoGate(new Set(["a"]));
  let calls = 0;
  gate.subscribe(() => {
    calls += 1;
  });
  assert.equal(gate.isPaused(), false);
  gate.setPaused(true);
  gate.setPaused(true);
  assert.equal(gate.isPaused(), true);
  assert.equal(calls, 1);
  assert.match(read("src/features/map/view/FeedSpotMedia.tsx"), /paused=\{paused \|\| covered\}/);
  assert.match(read("src/features/map/view/FeedList.tsx"), /useLayoutEffect\(\(\) => videoGate\.setPaused\(fullScreenOpen\)/);
});

test("the covered list follows the tap and mounts a new feed row by row", () => {
  const section = read("src/features/map/view/FeedSection.tsx");
  assert.match(section, /const listCtx = useDeferredValue\(ctx\);/);
  assert.match(section, /const rows = useCoveredList\(listCtx, level === "peek", feedShown, feedStops\.peek\);/);
  assert.match(section, /<FeedList ctx=\{rows\.listCtx\} listRef=\{listRef\} listKey=\{listKey\} covered=\{mapState\}/);
  // Under the cards the rows wait for idle after a switch, and come at once when the list starts to show.
  const covered = read("src/features/map/view/useCoveredList.ts");
  assert.match(covered, /if \(!covered \|\| opening\) built\.current = ctx;/);
  assert.match(covered, /\(\) => feedShown\.value > peek \+ 0\.5/);
  assert.match(covered, /stale\.value = 1;/);
  assert.match(section, /opacity: Math\.max\(stale\.value, interpolate\(feedShown\.value, \[feedStops\.peek, feedStops\.peek \+ CARDS_FADE\]/);
  assert.match(section, /const cardsRestart = useDeferredValue\(restart\);/);
  assert.match(section, /spots=\{listCtx\.displayedSpots\}\s+language=\{language\}\s+restartKey=\{`\$\{listCtx\.activeHubId\}:\$\{listCtx\.feedFollowingOnly\}:\$\{cardsRestart\}`\}/);
  const list = read("src/features/map/view/FeedList.tsx");
  assert.match(list, /export const FeedList = React\.memo\(/);
  assert.match(list, /initialNumToRender=\{covered \? 1 : 4\}\s+maxToRenderPerBatch=\{covered \? 1 : 4\}/);
  assert.match(list, /const unseen = covered && shownEpoch\.current !== mounted\.current\.epoch;/);
  assert.match(list, /windowSize=\{unseen \? 1 : 7\}/);
  assert.match(list, /const rowHubId = topicFromHubId\(activeHubId\) \? activeHubId : NEARBY_HUB_ID;/);
});

test("a hook's extra fields win over the screen's, which stay readable behind them", () => {
  const context = { alert: "screen", api: "api" };
  const input = withExtras(context, { alert: "native" });
  const { alert, api } = input;
  assert.deepEqual([alert, api], ["native", "api"]);
  context.api = "newer";
  assert.equal(input.api, "newer");
});

test("a press layer mounts with the first press", () => {
  const press = read("src/ui/controls/pressState.tsx");
  assert.match(press, /return press\.touched \? <TouchedLayer /);
  assert.match(press, /onPressIn: \(\) => \{\s+setTouched\(true\);/);
});

test("an open post renders nothing under it when it opens or closes", () => {
  const status = read("src/features/map/view/MapStatusSection.tsx");
  assert.match(status, /useAnimatedStyle\(\(\) => \(\{ opacity: postCover\.value \? 0 : 1 \}\)\)/);
  assert.match(status, /<MapFabs\s+hidden=\{covered\}/);
  assert.match(read("src/features/map/view/MapFabs.tsx"), /hidden && styles\.hidden/);
  assert.match(read("src/features/map/view/ShellTopBar.tsx"), /<TopBar\s+hidden=\{!avatarShown\}/);
  const sheet = read("src/features/map/view/SpotDetailSheet.tsx");
  assert.match(sheet, /useLayoutEffect\(\(\) => \{\s+if \(!hidden\) postCover\.value = closing \? 0 : 1;\s+\}, \[closing, hidden\]\);/);
  assert.match(sheet, /\(\) => \(\) => \{\s+postCover\.value = 0;/);
  const view = read("src/features/map/view/MapScreenView.tsx");
  assert.match(view, /importantForAccessibility=\{postOpen \? "no-hide-descendants" : "auto"\}/);
});
