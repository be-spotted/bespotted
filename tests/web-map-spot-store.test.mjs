import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  MAP_SPOT_CAP,
  coverageOf,
  dropMapSpots,
  editFeed,
  emptyMapSpots,
  forMapFeed,
  ingestFeed,
  ingestMapCards,
  ingestMapOnly,
  ingestMapPoints,
  isMapPoint,
  pruneMapSpots,
  resetMapSpots,
} = await import("../src/features/map/feed/mapSpotStore.ts");
const { loadMapTopUp, MAP_TOP_UP_PAGES } = await import("../src/features/map/feed/mapTopUp.ts");
const { loadMapExtras, pointsCoverage, requestMapPoints, spotFromPoint } = await import(
  "../src/features/map/feed/mapPoints.ts"
);

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const PWR = [17.0617, 51.1079];
const NOW = Date.parse("2026-11-15T12:00:00Z");
const KM_LAT = 1 / 111.32;
const KM_LNG = 1 / (111.32 * Math.cos((PWR[1] * Math.PI) / 180));

// A post `east` and `north` km from PWr.
const spot = (id, east = 0, north = 0, extra = {}) => ({
  id,
  latitude: PWR[1] + north * KM_LAT,
  longitude: PWR[0] + east * KM_LNG,
  caption: `post ${id}`,
  topics: "",
  isMeetup: false,
  authorId: "author",
  authorName: "Author",
  createdAt: "2026-11-15T10:00:00Z",
  expiresAt: "2026-11-17T10:00:00Z",
  ...extra,
});
const area = (east, north, radiusKm) => ({ center: [PWR[0] + east * KM_LNG, PWR[1] + north * KM_LAT], radiusKm });
const whole = (center, radiusKm) => ({ area: center === null ? null : area(...center, radiusKm), reach: null });
const ids = (list) => list.map((item) => item.id).sort();

const load = (state, list, coverage) => ingestFeed(state, list, coverage, NOW);

test("a load merges into the map: the feed list is the page, the map keeps what it showed near it", () => {
  let state = load(emptyMapSpots(), [spot("a"), spot("b", 0.5)], whole([0, 0], 1));
  state = load(state, [spot("b", 0.5, 0, { caption: "edited" }), spot("c", 2)], whole([1.5, 0], 1));
  assert.deepEqual(ids(state.feed), ["b", "c"]);
  assert.deepEqual(ids(state.mapOnly), ["a"]);
  assert.deepEqual(ids(state.spots), ["a", "b", "c"]);
  assert.equal(state.spots.find((item) => item.id === "b").caption, "edited", "the newest data wins");
});

test("map-only posts stay within twice the loaded area and go beyond it", () => {
  let state = load(emptyMapSpots(), [spot("near", 30), spot("far", 50), spot("north", 0, -38)], whole([0, 0], 60));
  state = load(state, [spot("center")], whole([0, 0], 20));
  assert.deepEqual(ids(state.mapOnly), ["near", "north"]);
});

test("zooming in never narrows the kept posts below a city view", () => {
  let state = load(emptyMapSpots(), [spot("a", 15), spot("b", 0, 20), spot("c", 45)], whole([0, 0], 50));
  state = load(state, [spot("center")], whole([0, 0], 0.5));
  assert.deepEqual(ids(state.mapOnly), ["a", "b"], "posts within 40 km stay, the rest goes");
});

test("a post the page proves gone leaves the map", () => {
  let state = load(emptyMapSpots(), [spot("a"), spot("b", 0.3), spot("c", 0.6)], whole([0, 0], 1));
  state = load(state, [spot("a"), spot("b", 0.3)], whole([0, 0], 1));
  assert.deepEqual(ids(state.spots), ["a", "b"]);
});

test("a full page proves only what is nearer than its last post", () => {
  let state = load(emptyMapSpots(), [spot("a"), spot("gone", 0.2), spot("beyond", 0.8)], whole([0, 0], 1));
  const page = [spot("a"), spot("b", 0.4)];
  state = load(state, page, coverageOf(page, area(0, 0, 1), 2));
  assert.deepEqual(ids(state.mapOnly), ["beyond"]);
});

test("coverage has no reach when the page was not full", () => {
  const page = [spot("a"), spot("b", 0.4)];
  assert.equal(coverageOf(page, area(0, 0, 1), 80).reach, null);
  assert.ok(coverageOf(page, area(0, 0, 1), 2).reach > 0);
  assert.equal(coverageOf(page, null, 2).reach, null);
});

test("the map holds at most the cap, dropping the farthest from the center first", () => {
  const many = Array.from({ length: 400 }, (_, index) => spot(`s${String(index).padStart(3, "0")}`, index * 0.01));
  let state = load(emptyMapSpots(), many, null);
  state = load(state, [spot("center")], { area: area(0, 0, 10), reach: 0 });
  assert.equal(state.spots.length, MAP_SPOT_CAP);
  assert.ok(state.mapOnly.every((item) => item.longitude <= PWR[0] + 3 * KM_LNG));
  assert.ok(state.mapOnly.some((item) => item.id === "s000"));
  assert.ok(!state.mapOnly.some((item) => item.id === "s399"));
});

// Keeps `kept` on the map while the feed list moves to another place.
const withMapOnly = () => {
  let state = load(emptyMapSpots(), [spot("kept", 3, 0, { authorId: "blocked" }), spot("other", 3.2)], whole([3, 0], 1));
  state = load(state, [spot("feed")], whole([0, 0], 2));
  assert.deepEqual(ids(state.mapOnly), ["kept", "other"]);
  return state;
};

test("deleting, hiding or blocking reaches the map-only posts", () => {
  const removeKept = (list) => list.filter((item) => item.id !== "kept");
  assert.deepEqual(ids(editFeed(withMapOnly(), removeKept, NOW).spots), ["feed", "other"]);
  const block = (list) => list.filter((item) => item.authorId !== "blocked");
  assert.deepEqual(ids(editFeed(withMapOnly(), block, NOW).spots), ["feed", "other"]);
});

test("a like on a map-only post updates it there and leaves the feed list alone", () => {
  const before = withMapOnly();
  const like = (list) => list.map((item) => (item.id === "kept" ? { ...item, liked: true, likesCount: 1 } : item));
  const after = editFeed(before, like, NOW);
  assert.equal(after.feed, before.feed);
  assert.equal(after.mapOnly.find((item) => item.id === "kept").liked, true);
  assert.notEqual(after.spots, before.spots);
});

test("a new post goes to the feed list, and a plain list replaces only the feed list", () => {
  const added = editFeed(withMapOnly(), (list) => [spot("new"), ...list], NOW);
  assert.deepEqual(ids(added.feed), ["feed", "new"]);
  assert.deepEqual(ids(added.mapOnly), ["kept", "other"]);
  const replaced = editFeed(withMapOnly(), [], NOW);
  assert.deepEqual(ids(replaced.feed), []);
  assert.deepEqual(ids(replaced.mapOnly), ["kept", "other"]);
});

test("an expired post does not linger on the map", () => {
  const expiring = spot("expiring", 3.4, 0, { expiresAt: "2026-11-15T12:30:00Z" });
  let state = load(emptyMapSpots(), [expiring, spot("stays", 3.2)], whole([3, 0], 1));
  state = load(state, [spot("feed")], whole([0, 0], 2));
  assert.ok(state.mapOnly.some((item) => item.id === "expiring"));
  const later = pruneMapSpots(state, Date.parse("2026-11-15T12:31:00Z"));
  assert.deepEqual(ids(later.mapOnly), ["stays"]);
  assert.equal(pruneMapSpots(later, Date.parse("2026-11-15T12:32:00Z")), later, "nothing to prune keeps the state");
});

test("a kept post whose signed picture lapsed falls back to the plain pin", () => {
  const expires = Math.floor(Date.parse("2026-11-15T12:10:00Z") / 1000);
  const pictured = spot("pictured", 3, 0, { imageUrl: `https://media.example/p.jpg?expires=${expires}&sig=x` });
  let state = load(emptyMapSpots(), [pictured], whole([3, 0], 1));
  state = load(state, [spot("feed")], whole([0, 0], 2));
  assert.ok(state.mapOnly[0].imageUrl);
  const later = pruneMapSpots(state, Date.parse("2026-11-15T12:11:00Z"));
  assert.equal(later.mapOnly[0].imageUrl, null);
  assert.equal(later.mapOnly[0].id, "pictured");
});

test("another feed or the home action starts the map over with that feed's next list", () => {
  const state = withMapOnly();
  assert.equal(state.identity, null);
  const named = forMapFeed(state, "guest:nearby:all", NOW);
  assert.equal(forMapFeed(named, "guest:nearby:all", NOW), named, "the same feed keeps its posts");
  for (const switched of [forMapFeed(named, "guest:following:all", NOW), resetMapSpots(named, NOW)]) {
    assert.deepEqual(ids(switched.mapOnly), []);
    assert.deepEqual(ids(switched.feed), ["feed"], "the old list stays drawn until the new one comes");
    const next = load(switched, [spot("fresh", 5)], whole([5, 0], 1));
    assert.deepEqual(ids(next.spots), ["fresh"], "nothing of the old feed is carried over");
    assert.equal(next.fresh, false);
  }
});

test("a reload with the same posts keeps the map's list, so the layout is not rebuilt", () => {
  const page = () => [spot("a"), spot("b", 0.5)];
  const first = load(emptyMapSpots(), page(), whole([0, 0], 1));
  const again = load(first, page(), whole([0, 0], 1));
  assert.equal(again.spots, first.spots);
  assert.equal(again.feed, first.feed);
  // A pan whose page leaves out a post the map keeps changes the feed list
  // but not what the map draws.
  const panned = load(again, [spot("a")], whole([-1.5, 0], 1));
  assert.deepEqual(ids(panned.feed), ["a"]);
  assert.equal(panned.spots, first.spots);
});

test("pages the map asked for itself add map-only posts and drop the ones they prove gone", () => {
  let state = load(emptyMapSpots(), [spot("old", 2.8)], whole([2.8, 0], 1));
  state = load(state, [spot("a")], { area: area(0, 0, 3), reach: 0 });
  assert.deepEqual(ids(state.mapOnly), ["old"]);
  const page = [spot("a"), spot("far", 2.5)];
  state = ingestMapOnly(state, page, whole([0, 0], 3), NOW);
  assert.deepEqual(ids(state.feed), ["a"]);
  assert.deepEqual(ids(state.mapOnly), ["far"]);
});

test("the map asks for more pages only while the view holds more posts", async () => {
  const asked = [];
  const pageOf = (start) => [spot(`p${start}`, start * 0.1), spot(`p${start + 1}`, (start + 1) * 0.1)];
  const list = async (params) => {
    asked.push(params);
    return pageOf(asked.length * 2);
  };
  const input = { firstPage: pageOf(0), params: { lat: PWR[1], lng: PWR[0] }, area: area(0, 0, 80), pageSize: 2, list };
  const wide = await loadMapTopUp({ ...input, view: area(0, 0, 10), isCurrent: () => true });
  assert.equal(asked.length, MAP_TOP_UP_PAGES);
  assert.ok(asked.every((params) => params.cursorId && params.limit === 2));
  assert.deepEqual(ids(wide.spots), ["p2", "p3", "p4", "p5"]);
  assert.ok(wide.coverage.reach > 0);

  asked.length = 0;
  assert.equal(await loadMapTopUp({ ...input, view: area(0, 0, 0.05), isCurrent: () => true }), null);
  assert.equal(asked.length, 0, "a page that already reaches past the view is enough");
  assert.equal(await loadMapTopUp({ ...input, firstPage: [spot("a")], view: area(0, 0, 10), isCurrent: () => true }), null);
  assert.equal(await loadMapTopUp({ ...input, view: area(0, 0, 10), isCurrent: () => false }), null);
});

test("the map's posts live in memory only, and the spot cache keeps the feed's own", () => {
  for (const path of [
    "src/features/map/feed/mapSpotStore.ts",
    "src/features/map/feed/useMapSpotStore.ts",
    "src/features/map/feed/mapTopUp.ts",
    "src/features/map/feed/mapPoints.ts",
    "src/features/map/feed/useMapSpotCards.ts",
  ]) {
    assert.doesNotMatch(source(path), /localStorage|sessionStorage|indexedDB|AsyncStorage/, path);
  }
  assert.match(source("webapp/src/features/map/controller/useMapState.ts"), /items\.filter\(\(spot\) => !isMapOnlySpot\(spot\.id\)\)/);
});

test("the map, its press handling and the group panel draw from the map's posts", () => {
  const layer = source("webapp/src/features/map/MapLayerSection.tsx");
  assert.doesNotMatch(layer, /ctx\.spotsWithMetrics/);
  assert.match(layer, /spots: ctx\.mapSpotsWithMetrics/);
  assert.match(source("src/features/map/feed/useSpotGroupPanel.ts"), /mapSpotsById\.get\(id\)/);
  assert.match(source("webapp/src/features/map/controller/useSpotActionsController.ts"), /mapSpotsById\.get\(spotId\)/);
  assert.match(source("webapp/src/features/shell/NavRail.tsx"), /ctx\.resetMapSpots\(\)/);
  assert.match(source("src/features/map/composer/useSpotRemoval.ts"), /setSpots\(\(prev\) => prev\.filter\(\(item\) => item\.id !== spot\.id\)\)/);
});

// A point `east` and `north` km from PWr, as the points route sends it.
const point = (id, east = 0, north = 0, extra = {}) =>
  spotFromPoint({
    id,
    latitude: PWR[1] + north * KM_LAT,
    longitude: PWR[0] + east * KM_LNG,
    createdAt: "2026-11-15T10:00:00Z",
    expiresAt: "2026-11-17T10:00:00Z",
    initial: "A",
    ...extra,
  });

test("points fill the view beside the feed and give way to cards", () => {
  let state = load(emptyMapSpots(), [spot("a")], whole([0, 0], 3));
  state = ingestMapPoints(state, [point("a"), point("b", 1), point("c", 2)], whole([0, 0], 3), NOW);
  assert.deepEqual(ids(state.feed), ["a"]);
  assert.deepEqual(ids(state.spots), ["a", "b", "c"]);
  assert.ok(!isMapPoint(state.spots.find((item) => item.id === "a")), "the feed's card wins over its point");
  assert.ok(isMapPoint(state.spots.find((item) => item.id === "b")));

  state = ingestMapCards(state, [spot("b", 1)], NOW);
  assert.ok(!isMapPoint(state.spots.find((item) => item.id === "b")));
  const card = state.spots.find((item) => item.id === "b");
  state = ingestMapPoints(state, [point("b", 1, 0, { repliesCount: 3 }), point("c", 2)], whole([0, 0], 3), NOW);
  const kept = state.spots.find((item) => item.id === "b");
  assert.ok(!isMapPoint(kept), "a later point keeps the loaded card");
  assert.equal(kept.caption, card.caption);
  assert.equal(kept.repliesCount, 3, "with the point's fresh counts");
});

test("a full list of points proves the posts missing from it gone; a cut one only up to its reach", () => {
  let state = ingestMapPoints(emptyMapSpots(), [point("a", 0.5), point("b", 1), point("c", 2)], whole([0, 0], 3), NOW);
  state = ingestMapPoints(state, [point("a", 0.5)], whole([0, 0], 3), NOW);
  assert.deepEqual(ids(state.spots), ["a"]);

  state = ingestMapPoints(state, [point("b", 1), point("c", 2), point("d", 2.5)], whole([0, 0], 3), NOW);
  const cut = [point("b", 1)];
  state = ingestMapPoints(state, cut, pointsCoverage(cut, area(0, 0, 3), true), NOW);
  assert.deepEqual(ids(state.spots), ["b", "c", "d"], "posts past a cut list's last one stay");
});

test("points keep the store's rules: keep area, cap, expiry, removal and reset", () => {
  let state = load(emptyMapSpots(), [spot("feed")], whole([0, 0], 20));
  state = ingestMapPoints(state, [point("near", 30), point("far", 50), point("old", 0.2, 0, { expiresAt: "2026-11-15T11:00:00Z" })], whole([0, 0], 60), NOW);
  assert.deepEqual(ids(state.mapOnly), ["near"]);

  const many = Array.from({ length: MAP_SPOT_CAP + 20 }, (_, index) => point(`p${index}`, index * 0.001));
  state = ingestMapPoints(state, many, whole([0, 0], 3), NOW);
  assert.equal(state.spots.length, MAP_SPOT_CAP);
  assert.ok(state.spots.some((item) => item.id === "p0") && !state.spots.some((item) => item.id === `p${MAP_SPOT_CAP + 19}`));

  state = dropMapSpots(state, new Set(["p0"]), NOW);
  assert.ok(!state.spots.some((item) => item.id === "p0"));
  assert.equal(forMapFeed(state, "other", NOW).mapOnly.length, 0);
  assert.equal(resetMapSpots(state, NOW).mapOnly.length, 0);
});

test("a feed edit never sees points and never drops them", () => {
  let state = load(emptyMapSpots(), [spot("a")], whole([0, 0], 3));
  state = ingestMapCards(state, [spot("card", 1)], NOW);
  state = ingestMapPoints(state, [point("card", 1), point("p", 1.2)], whole([0, 0], 3), NOW);
  const seen = [];
  state = editFeed(
    state,
    (previous) => {
      seen.push(...previous.map((item) => item.id));
      return previous.filter((item) => item.caption).filter((item) => item.id !== "card");
    },
    NOW,
  );
  assert.deepEqual(seen.sort(), ["a", "card"]);
  assert.deepEqual(ids(state.spots), ["a", "p"]);
});

test("a point carries no text or author, and an anonymous one no letter", () => {
  const named = point("n", 0, 0, { picture: "/uploads/x.jpg?sig=1", repliesCount: 2, likesCount: 1 });
  assert.equal(named.caption, "");
  assert.equal(named.authorId, "");
  assert.equal(named.authorName, "A");
  assert.equal(named.imageUrl, "/uploads/x.jpg?sig=1");
  assert.equal(named.repliesCount, 2);
  const anonymous = point("x", 0, 0, { isAnonymous: true, initial: undefined });
  assert.equal(anonymous.authorName, "");
  assert.ok(anonymous.isAnonymous);
});

test("the map asks for points of the view beside the feed and falls back to the top-up", async () => {
  const asked = [];
  const view = area(0, 0, 2);
  const points = requestMapPoints(view, { followingOnly: true, topic: "kawa", lat: 1 }, async (params) => {
    asked.push(params);
    return { points: [{ id: "a", latitude: PWR[1], longitude: PWR[0], createdAt: "x", expiresAt: "y" }], truncated: false };
  });
  const listed = [];
  const topUp = {
    firstPage: [spot("f0"), spot("f1", 0.1)],
    params: { lat: PWR[1], lng: PWR[0] },
    area: area(0, 0, 80),
    view,
    pageSize: 2,
    list: async (params) => {
      listed.push(params);
      return [spot("t", 0.5)];
    },
    isCurrent: () => true,
  };
  const more = await loadMapExtras(points, topUp);
  assert.ok(more.points);
  assert.deepEqual(ids(more.spots), ["a"]);
  assert.equal(more.coverage.reach, null);
  assert.equal(listed.length, 0, "points replace the extra pages");
  assert.equal(asked[0].followingOnly, true);
  assert.equal(asked[0].topic, "kawa");
  assert.ok(asked[0].west < PWR[0] && asked[0].east > PWR[0] && asked[0].south < PWR[1] && asked[0].north > PWR[1]);
  assert.equal("lat" in asked[0], false);

  const missing = requestMapPoints(view, {}, async () => {
    throw new Error("404");
  });
  const fallback = await loadMapExtras(missing, topUp);
  assert.equal(fallback.points, false);
  assert.deepEqual(ids(fallback.spots), ["t"]);
  assert.equal(listed.length, 1);

  const wrongShape = requestMapPoints(view, {}, async () => ({ id: "points" }));
  assert.equal((await loadMapExtras(wrongShape, topUp)).points, false);
  assert.equal(await loadMapExtras(requestMapPoints(view, {}, async () => ({ points: [], truncated: false })), { ...topUp, isCurrent: () => false }), null);
});

test("whatever reads a post from the map loads the card of a point first", () => {
  assert.match(source("webapp/src/features/map/controller/useSpotActionsController.ts"), /withMapCard\(pressed/);
  assert.match(source("webapp/src/features/map/useOpenSpotMarker.ts"), /!isMapPoint\(spot\)/);
  assert.match(source("webapp/src/features/map/SpotGroupFeed.tsx"), /loadMapSpotCards\(/);
  assert.match(source("webapp/src/features/map/MapScreenView.tsx"), /loadHoveredCard\(hover\)/);
});
