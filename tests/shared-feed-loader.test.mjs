import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);
register("./support/memory-async-storage-loader.mjs", import.meta.url);

const { createFeedLoads } = await import("../src/features/map/feed/feedLoad.ts");
const { feedQuery } = await import("../src/features/map/feed/feedQueryKey.ts");
const { INITIAL_CENTER, SPOT_PAGE_SIZE } = await import("../src/lib/configConstants.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const future = new Date(Date.now() + 3_600_000).toISOString();
const spot = (id, longitude = 17.06, latitude = 51.1, minutesAgo = 1) => ({
  id,
  latitude,
  longitude,
  caption: `post ${id}`,
  createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  expiresAt: future,
});
const page = (count, prefix = "p") => Array.from({ length: count }, (_, index) => spot(`${prefix}${index}`, 17.06, 51.1, index + 1));
const area = (lng, lat, radiusKm) => ({ center: [lng, lat], radiusKm });
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// One feed: a fake API, the screen's setters, and the memory every load shares.
function feed({ list = async () => [], points = null, ...overrides } = {}) {
  const calls = { list: [], points: [], applied: [], snacks: [], feedArea: [], loading: [], hasMore: [], listArea: [], mapLoad: [], refreshing: [], failed: [], mapPoints: [], listKey: [] };
  const spotsRef = { current: [] };
  const paginationCursorRef = { current: null };
  const api = {
    spots: {
      list: (params) => {
        calls.list.push(params);
        return list(params, calls.list.length);
      },
      points: (box) => {
        calls.points.push(box);
        return points ? points(box) : Promise.reject(new Error("no route"));
      },
      remove: async () => undefined,
    },
  };
  const input = {
    activeFeedArea: null,
    activeHubId: "nearby",
    api,
    applySpotList: (items, options) => {
      calls.applied.push({ ids: items.map((item) => item.id), options });
      spotsRef.current = items;
      return items;
    },
    currentUserId: "",
    demo: false,
    feedFollowingOnly: false,
    getVisibleArea: () => null,
    hideOfficialPosts: false,
    keptListRef: { current: { keep: false, area: null } },
    language: "en",
    mapSpots: {
      keepMapSpotsFor: () => undefined,
      ingestMapSpots: (items) => calls.mapPoints.push({ kind: "cards", count: items.length }),
      ingestMapPoints: (items) => calls.mapPoints.push({ kind: "points", count: items.length }),
    },
    paginationCursorRef,
    position: [17.0617, 51.1079],
    readOnlyGuest: true,
    readSpotCache: async () => ({ spots: [], area: null }),
    setFeedArea: (value) => calls.feedArea.push(value),
    setHasMoreSpots: (value) => calls.hasMore.push(value),
    setLoading: (value) => calls.loading.push(value),
    setLoadingMore: () => undefined,
    setSnack: (value) => calls.snacks.push(value),
    spotsRef,
    ...overrides,
  };
  const loads = createFeedLoads();
  const view = {
    setFeedListArea: (value) => calls.listArea.push(value),
    setFeedListKey: (value) => calls.listKey.push(value),
    setFeedLoadFailed: (value) => calls.failed.push(value),
    setFeedRefreshing: (value) => calls.refreshing.push(value),
    setFeedStale: (value) => (calls.stale ??= []).push(value),
    setFeedOffline: () => undefined,
    setMapLoad: (value) => calls.mapLoad.push(value),
  };
  const loader = (more = {}) => loads({ ...input, ...more }, view);
  return { calls, input, loader, spotsRef, paginationCursorRef };
}

test("a first load asks for one page around the position and shows it", async () => {
  const { calls, loader } = feed({ list: async () => page(3) });
  assert.equal(await loader()(), true);
  assert.deepEqual(calls.list, [{ lat: 51.1079, lng: 17.0617, limit: SPOT_PAGE_SIZE }]);
  assert.deepEqual(calls.applied.at(-1).ids, ["p0", "p1", "p2"]);
  assert.deepEqual(calls.loading, [true, false], "only a first load with nothing to show blocks");
  assert.equal(calls.hasMore.at(-1), false);
  assert.deepEqual(calls.points, [], "no visible area: no map points are asked for");
  await settle();
  assert.equal(calls.mapLoad.at(-1).ready, true);
});

test("without an area or a position the list follows the place the map opens on", async () => {
  const { calls, loader } = feed({ position: null });
  await loader()();
  assert.equal(calls.list[0].lat, INITIAL_CENTER[1]);
  assert.equal(calls.list[0].lng, INITIAL_CENTER[0]);
  assert.match(feedQuery({ activeHubId: "nearby", area: null, currentUserId: "", feedFollowingOnly: false, hideOfficialPosts: false, position: null, readOnlyGuest: true }).key, /^guest:nearby:17\.062,51\.108:default:all$/);
});

test("an area asks with its radius, and the points of the map beside the list", async () => {
  const shown = area(17, 51, 3);
  const { calls, loader } = feed({
    list: async () => page(2),
    points: async () => ({ points: [{ id: "x", latitude: 51, longitude: 17, createdAt: future, expiresAt: future }], truncated: false }),
  });
  await loader({ activeFeedArea: shown })();
  assert.deepEqual(calls.list[0], { lat: 51, lng: 17, radiusKm: 3, limit: SPOT_PAGE_SIZE });
  assert.equal(calls.points.length, 1);
  assert.deepEqual(calls.listArea.at(-1), shown);
  await settle();
  assert.deepEqual(calls.mapPoints, [{ kind: "points", count: 1 }]);
});

test("a smaller area inside a complete list is shown from it, without a request", async () => {
  const { calls, loader } = feed({ list: async () => [spot("in", 17.0, 51.0), spot("out", 17.5, 51.0)] });
  await loader({ activeFeedArea: area(17.2, 51, 40) })();
  assert.equal(await loader({ activeFeedArea: area(17, 51, 2) })(), true);
  assert.equal(calls.list.length, 1);
  assert.deepEqual(calls.applied.at(-1).ids, ["in"]);
});

test("a feed counts as shown only once its own list, or its failure, is in", async () => {
  const keyOf = (activeHubId) => feedQuery({ activeHubId, area: null, currentUserId: "", feedFollowingOnly: false, hideOfficialPosts: false, position: [17.0617, 51.1079], readOnlyGuest: true }).key;
  const events = deferred();
  const { calls, loader } = feed({ list: (_params, call) => (call === 2 ? events.promise : Promise.resolve(page(2))) });
  await loader()();
  assert.equal(calls.listKey.at(-1), keyOf("nearby"));
  const before = calls.listKey.length;
  const switched = loader({ activeHubId: "meetups" })();
  await settle();
  assert.equal(calls.listKey.length, before, "the old feed's posts are not the new feed's list");
  events.resolve(page(1, "e"));
  await switched;
  assert.equal(calls.listKey.at(-1), keyOf("meetups"));
  const back = loader()();
  assert.equal(calls.listKey.at(-1), keyOf("nearby"), "a list kept in memory shows at once");
  await back;
  const { calls: failed, loader: failing } = feed({ list: async () => Promise.reject(new Error("offline")) });
  await failing({ activeHubId: "meetups" })();
  assert.equal(failed.listKey.at(-1), keyOf("meetups"));
});

test("a stale answer cannot replace the list of a newer area", async () => {
  const first = deferred();
  const { calls, loader } = feed({ list: (_params, call) => (call === 1 ? first.promise : Promise.resolve([spot("new")])) });
  const older = loader({ activeFeedArea: area(10, 50, 3) })();
  await loader({ activeFeedArea: area(17, 51, 3) })();
  first.resolve([spot("old")]);
  await older;
  assert.deepEqual(calls.applied.at(-1).ids, ["new"]);
  assert.deepEqual(calls.listArea.at(-1), area(17, 51, 3));
});

test("a reused area takes a new request too, so an older answer still on its way is dropped", async () => {
  const pending = deferred();
  const { calls, loader } = feed({ list: (_params, call) => (call === 2 ? pending.promise : Promise.resolve([spot("in", 17.0, 51.0)])) });
  await loader({ activeFeedArea: area(17.2, 51, 40) })();
  const elsewhere = loader({ activeFeedArea: area(10, 50, 3) })();
  await loader({ activeFeedArea: area(17, 51, 2) })();
  assert.equal(calls.loading.at(-1), false);
  assert.equal(calls.refreshing.at(-1), false);
  pending.resolve([spot("far", 10, 50)]);
  await elsewhere;
  assert.deepEqual(calls.applied.at(-1).ids, ["in"]);
});

test("paging goes on from the cursor and refuses a second page while one is loading", async () => {
  const more = deferred();
  const { calls, loader } = feed({ list: (_params, call) => (call === 1 ? Promise.resolve(page(SPOT_PAGE_SIZE)) : more.promise) });
  const load = loader();
  await load();
  const paging = load(true);
  assert.equal(await load(true), undefined, "a second page waits for the first");
  more.resolve([spot("next", 17.06, 51.1, 500)]);
  await paging;
  assert.equal(calls.list.length, 2);
  assert.ok(calls.list[1].cursorBefore && calls.list[1].cursorId, "the next page starts after the last post");
  assert.equal(calls.applied.at(-1).ids.at(-1), "next");
});

test("a failed page keeps paging open, and the next try waits a moment", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { calls, loader } = feed({
    list: (_params, call) =>
      call === 1 ? Promise.resolve(page(SPOT_PAGE_SIZE)) : call === 2 ? Promise.reject(new Error("offline")) : Promise.resolve([spot("next", 17.06, 51.1, 500)]),
  });
  const load = loader();
  await load();
  calls.hasMore.length = 0;
  await load(true);
  assert.deepEqual(calls.hasMore, [], "a failed page is not the end of the list");
  assert.equal(calls.snacks.length, 1);
  assert.equal(await load(true), undefined, "a scroll right after the failure does not ask again");
  assert.equal(calls.list.length, 2);
  now += 5000;
  await load(true);
  assert.equal(calls.list.length, 3);
  assert.equal(calls.applied.at(-1).ids.at(-1), "next");
});

test("a live reload gives way to a load the user started, and keeps a paged list", async () => {
  const pending = deferred();
  const { calls, loader, spotsRef } = feed({ list: (_params, call) => (call === 1 ? pending.promise : Promise.resolve([{ ...spot("p0"), caption: "edited" }])) });
  const load = loader();
  const userLoad = load();
  assert.equal(await load(false, false, true), false);
  pending.resolve(page(3));
  await userLoad;
  spotsRef.current = page(SPOT_PAGE_SIZE + 1);
  assert.equal(await load(false, false, true), true);
  const kept = calls.applied.at(-1).ids;
  assert.equal(kept.length, SPOT_PAGE_SIZE + 1, "the longer list stays");
});

test("a failed area load goes back to nearby with a notice", async () => {
  const { calls, loader } = feed({ list: async () => Promise.reject(new Error("offline")) });
  await loader({ activeFeedArea: area(17, 51, 3) })();
  assert.deepEqual(calls.feedArea, [null]);
  assert.equal(calls.snacks.length, 1);
});

test("a failed first load with nothing to show is an error state", async () => {
  const { calls, loader } = feed({ list: async () => Promise.reject(new Error("offline")) });
  await loader()();
  assert.equal(calls.failed.at(-1), true);
  assert.deepEqual(calls.snacks, []);
});

test("both clients load the feed through the shared core", () => {
  const web = read("webapp/src/features/map/controller/useFeedController.ts");
  const native = read("src/features/map/feed/useSpotFeed.ts");
  const core = read("src/features/map/feed/useFeedLoader.ts");
  assert.match(core, /useState\(createFeedLoads\)/);
  assert.match(web, /from "@shared\/features\/map\/feed\/useFeedLoader"/);
  assert.match(web, /useFeedLoader\(\{/);
  assert.match(web, /useFeedAreaFollow\(\{/);
  assert.match(web, /loadSpots: feed\.loadSpots/);
  assert.match(native, /from "\.\/useFeedLoader"/);
  assert.match(native, /useFeedLoader\(\{/);
  for (const wrapper of [web, native]) {
    assert.doesNotMatch(wrapper, /api\.spots\.list|createFeedLoads|feedRequestRef/, "a wrapper never loads the list itself");
  }
});

test("an app feed switch starts its load in the tap; the web keeps loading from the render", () => {
  const core = read("src/features/map/feed/useFeedLoader.ts");
  assert.match(core, /if \(enabled && startedKey\.current !== queryKey\) void loadSpots\(\);/);
  assert.match(core, /useEffect\(\(\) => \{\s+startedKey\.current = null;\s+\}\);/);
  const navigation = read("src/features/map/feed/useFeedNavigation.ts");
  assert.match(navigation, /startFeedSwitch\?\.\(chipId, false\);\s+setFeedFollowingOnly\(false\);/);
  assert.match(navigation, /startFeedSwitch\?\.\(NEARBY_HUB_ID, true\);\s+setActiveHubId\(NEARBY_HUB_ID\);/);
  const native = read("src/features/map/feed/useSpotFeed.ts");
  assert.match(native, /clearFeedArea\(\);\s+startSwitch\(\{ activeHubId: hubId, feedFollowingOnly: followingOnly, feedArea: null, position: feedPosition, enabled: startApplied && locationReady \}\);/);
  for (const path of ["webapp/src/features/map/controller/useFeedController.ts", "webapp/src/features/map/controller/useNotificationsController.ts"]) {
    assert.doesNotMatch(read(path), /startSwitch|startFeedSwitch/, path);
  }
});

test("the web feed sends only the shared position, never the device position", () => {
  const web = read("webapp/src/features/map/controller/useFeedController.ts");
  assert.match(web, /position: sharedPosition,/);
  assert.doesNotMatch(web, /userPosition/);
  for (const path of ["src/features/map/feed/feedLoad.ts", "src/features/map/feed/useFeedLoader.ts", "src/features/map/feed/feedQueryKey.ts"]) {
    assert.doesNotMatch(read(path), /userPosition|window\.|document\./, path);
  }
});
