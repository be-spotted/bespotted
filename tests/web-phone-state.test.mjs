import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { feedBeforeTopic, groupOpening, phoneFeedOpen, phoneRootBack, phoneTopicLayer, rowReturn, showOnMapPlan } =
  await import(
  "../src/features/map/navigation/phoneState.ts"
);

const feed = (overrides = {}) => ({ wide: false, feedSheetLevel: "peek", activeHubId: "nearby", ...overrides });

test("the map state with the feed is the phone's root: back leaves the app there", () => {
  assert.equal(phoneRootBack(feed()), null);
  assert.equal(phoneFeedOpen(feed()), false);
});

test("back from the list state returns to the map state", () => {
  assert.equal(phoneRootBack(feed({ feedSheetLevel: "full" })), "list");
  assert.equal(phoneFeedOpen(feed({ feedSheetLevel: "full" })), true);
});

test("a topic list closes before the list state", () => {
  assert.equal(phoneRootBack(feed({ activeHubId: "topic:nauka" })), "topic");
  assert.equal(phoneRootBack(feed({ activeHubId: "topic:nauka", feedSheetLevel: "full" })), "topic");
  assert.equal(phoneTopicLayer(feed({ activeHubId: "topic:nauka" })), "nauka");
  assert.equal(phoneTopicLayer(feed()), null);
});

test("wide screens keep none of the phone states", () => {
  const wide = feed({ wide: true, feedSheetLevel: "full", activeHubId: "topic:nauka" });
  assert.equal(phoneRootBack(wide), null);
  assert.equal(phoneFeedOpen(wide), false);
  assert.equal(phoneTopicLayer(wide), null);
});

test("show on map keeps a list that holds the post", () => {
  const listed = [{ id: "p1" }, { id: "p2" }];
  const events = { activeHubId: "events", feedFollowingOnly: false };
  assert.deepEqual(showOnMapPlan(listed, "p2", events), { followMap: false, switchToNearby: false });
});

test("show on map follows the map to a post the list lacks, in Okolica", () => {
  const nearby = { activeHubId: "nearby", feedFollowingOnly: false };
  assert.deepEqual(showOnMapPlan([{ id: "p1" }], "far", nearby), { followMap: true, switchToNearby: false });
  for (const feed of [
    { activeHubId: "events", feedFollowingOnly: false },
    { activeHubId: "nearby", feedFollowingOnly: true },
    { activeHubId: "topic:nauka", feedFollowingOnly: false },
  ]) {
    assert.deepEqual(showOnMapPlan([], "p1", feed), { followMap: true, switchToNearby: true }, feed.activeHubId);
  }
});

test("closing a topic returns to the feed it replaced", () => {
  const events = { hubId: "events", followingOnly: false };
  assert.deepEqual(feedBeforeTopic(events, null), events);
  const following = { hubId: "nearby", followingOnly: true };
  assert.deepEqual(feedBeforeTopic(following, events), following);
  // A topic opened from another topic keeps the feed under the first one.
  assert.deepEqual(feedBeforeTopic({ hubId: "topic:nauka", followingOnly: false }, events), events);
});

test("a group opened from the map state raises the list, and lowers it on the way out", () => {
  assert.deepEqual(groupOpening({ wide: false, feedSheetLevel: "peek" }), { raisesList: true });
});

test("a group opened from the list state leaves the list as it is on the way out", () => {
  assert.deepEqual(groupOpening({ wide: false, feedSheetLevel: "full" }), { raisesList: false });
});

test("wide screens never move the feed for a group", () => {
  assert.deepEqual(groupOpening({ wide: true, feedSheetLevel: "peek" }), { raisesList: false });
});

const camera = { center: [17.0869, 51.104], zoom: 14.99, bearing: 25, pitch: 0 };
const spots = [
  { id: "p1", longitude: 17.06, latitude: 51.11 },
  { id: "p4", longitude: 17.087, latitude: 51.104 },
  { id: "p5", longitude: 17.09, latitude: 51.1 },
];
const memory = (overrides = {}) => ({
  feed: "nearby:false",
  cardId: "p4",
  cardAt: [17.087, 51.104],
  camera,
  placeToken: 3,
  ...overrides,
});
const now = (overrides = {}) => ({ feed: "nearby:false", placeToken: 3, spots, ...overrides });

test("leaving the list puts back the same card under the same camera", () => {
  assert.deepEqual(rowReturn(memory(), now()), { cardId: "p4", camera });
});

test("the remembered post is gone: the nearest card, under the same camera", () => {
  const gone = spots.filter((spot) => spot.id !== "p4");
  assert.deepEqual(rowReturn(memory(), now({ spots: gone })), { cardId: "p5", camera });
  assert.deepEqual(rowReturn(memory(), now({ spots: [] })), { cardId: null, camera });
});

test("a place picked on purpose in between wins: nothing is put back", () => {
  assert.equal(rowReturn(memory(), now({ placeToken: 4 })), null);
});

test("another feed starts its own row", () => {
  assert.equal(rowReturn(memory(), now({ feed: "events:false" })), null);
});

test("a row that never settled on a card or a camera puts nothing back", () => {
  assert.equal(rowReturn(memory({ cardId: null, cardAt: null, camera: null }), now()), null);
  assert.deepEqual(rowReturn(memory({ camera: null }), now()), { cardId: "p4", camera: null });
});

test("every way back to the map state goes through the card row's memory", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const panel = read("src/features/map/feed/useSpotGroupPanel.ts");
  assert.match(panel, /groupOpening\(\{ wide, feedSheetLevel \}\)\.raisesList/);
  assert.match(panel, /if \(raisedList\.current && !wide\) showFeedLevel\("peek"\);/);
  assert.doesNotMatch(panel, /flyTo|jumpTo/);
  const focus = read("webapp/src/features/map/useFeedCardFocus.ts");
  assert.match(focus, /const back = rowReturn\(memory\.current, \{ feed, placeToken: mapPlaceToken\.current/);
  assert.match(focus, /if \(back\.camera\) mapRef\.current\?\.jumpTo\(back\.camera\);/);
  assert.match(focus, /saved\.camera = !moving \? map\.getCamera\(\)/);
  assert.match(read("webapp/src/features/map/controller/useShowOnMap.ts"), /current\.choseMapPlace\(\);/);
  const search = read("webapp/src/features/map/controller/useSearchSelection.ts");
  assert.equal(search.match(/choseMapPlace\(\);/g)?.length, 2);
  assert.match(read("webapp/src/features/map/controller/useMapPlaceChoice.ts"), /choseMapPlace\(\);\n      return apply\(/);
  assert.match(read("webapp/src/features/map/controller/useEscapeChain.ts"), /if \(c\.spotGroup\) return c\.closeSpotGroup;/);
  assert.match(read("webapp/src/features/map/SpotGroupFeed.tsx"), /navigateBack\(ctx\.closeSpotGroup\)/);
});
