import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);
register("./support/memory-async-storage-loader.mjs", import.meta.url);

const { createFeedLoads } = await import("../src/features/map/feed/feedLoad.ts");
const { ApiRequestError } = await import("../src/lib/api/ApiRequestError.ts");
const { keptListFor } = await import("../src/features/map/feed/feedAreaReuse.ts");
const { coversMostOf } = await import("../src/features/map/feed/feedArea.ts");
const { readSpotCache, writeSpotCache } = await import("../src/features/spots/storage.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const future = new Date(Date.now() + 3_600_000).toISOString();
const spot = (id, longitude = 17.03, latitude = 51.11) => ({
  id,
  latitude,
  longitude,
  caption: `post ${id}`,
  createdAt: new Date(Date.now() - 60_000).toISOString(),
  expiresAt: future,
});
const area = (lng, lat, radiusKm) => ({ center: [lng, lat], radiusKm });
const deferred = () => {
  let resolve;
  const promise = new Promise((yes) => (resolve = yes));
  return { promise, resolve };
};

function feed({ kept = { spots: [], area: null }, list = async () => [] } = {}) {
  const calls = { applied: [], cacheReads: 0, feedArea: [], loading: [], offline: [], stale: [], listArea: [] };
  const spotsRef = { current: [] };
  const keptListRef = { current: { keep: false, area: null } };
  const input = {
    activeFeedArea: null,
    activeHubId: "nearby",
    api: { spots: { list, points: () => Promise.reject(new Error("no route")), remove: async () => undefined } },
    applySpotList: (items, options) => {
      calls.applied.push({ ids: items.map((item) => item.id), options, keptAs: keptListRef.current });
      spotsRef.current = items;
      return items;
    },
    currentUserId: "",
    demo: false,
    feedFollowingOnly: false,
    getVisibleArea: () => null,
    hideOfficialPosts: false,
    keptListRef,
    language: "en",
    mapSpots: { keepMapSpotsFor: () => undefined, ingestMapSpots: () => undefined, ingestMapPoints: () => undefined },
    paginationCursorRef: { current: null },
    position: [17.0617, 51.1079],
    readOnlyGuest: true,
    readSpotCache: async () => {
      calls.cacheReads += 1;
      return kept;
    },
    setFeedArea: (value) => calls.feedArea.push(value),
    setHasMoreSpots: () => undefined,
    setLoading: (value) => calls.loading.push(value),
    setLoadingMore: () => undefined,
    setSnack: () => undefined,
    spotsRef,
  };
  const view = {
    setFeedListArea: (value) => calls.listArea.push(value),
    setFeedListKey: () => undefined,
    setFeedLoadFailed: () => undefined,
    setFeedRefreshing: () => undefined,
    setFeedStale: (value) => calls.stale.push(value),
    setFeedOffline: (value) => calls.offline.push(value),
    setMapLoad: () => undefined,
  };
  const loads = createFeedLoads();
  return { calls, keptListRef, loader: (more = {}) => loads({ ...input, ...more }, view) };
}

const city = area(17.03, 51.11, 4);

test("about the same area counts, a far or much smaller one does not", () => {
  assert.equal(coversMostOf(city, area(17.035, 51.112, 4.2)), true);
  assert.equal(coversMostOf(city, area(17.2, 51.11, 4)), false, "another part of the region");
  assert.equal(coversMostOf(area(17.03, 51.11, 1), city), false, "a street view does not stand for the city");
});

test("a kept list shows for the place it was the list of", () => {
  const inside = spot("in");
  const outside = spot("out", 17.5, 51.11);
  assert.deepEqual(keptListFor({ spots: [inside, outside], area: null }, null), [inside, outside]);
  assert.deepEqual(keptListFor({ spots: [inside], area: city }, null), [], "an area's list never stands for the surroundings");
  assert.deepEqual(keptListFor({ spots: [inside, outside], area: city }, city), [inside], "only the posts inside the area");
  assert.deepEqual(keptListFor({ spots: [inside, outside], area: null }, city), [inside]);
  assert.deepEqual(keptListFor({ spots: [inside], area: area(19.9, 50.06, 4) }, city), []);
});

test("a start on a map area shows the kept list of that area before the first page", async () => {
  const pending = deferred();
  const { calls, loader } = feed({ kept: { spots: [spot("kept"), spot("far", 18, 51.11)], area: city }, list: () => pending.promise });
  const load = loader({ activeFeedArea: city })();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(calls.applied.at(-1).ids, ["kept"]);
  assert.equal(calls.applied.at(-1).options?.cache, undefined, "the filtered kept list never replaces a longer one");
  assert.equal(calls.loading.at(-1), false);
  assert.deepEqual(calls.listArea.at(-1), city);
  pending.resolve([spot("fresh")]);
  await load;
  assert.deepEqual(calls.applied.at(-1).ids, ["fresh"]);
  assert.equal(calls.applied.at(-1).options.cache, true, "the area's list is kept for the next start");
});

test("a pan to a new area keeps the list on screen and never reads the kept one", async () => {
  const { calls, loader } = feed({ kept: { spots: [spot("kept")], area: city }, list: async () => [spot("first")] });
  await loader({ activeFeedArea: area(17.2, 51.11, 4) })();
  const reads = calls.cacheReads;
  await loader({ activeFeedArea: city })();
  assert.equal(calls.cacheReads, reads);
  assert.ok(!calls.applied.some((entry) => entry.ids.includes("kept")));
});

test("offline, a start on a map area keeps its kept list as older instead of going to nearby", async () => {
  const { calls, loader } = feed({ kept: { spots: [spot("kept")], area: city }, list: async () => Promise.reject(new Error("offline")) });
  await loader({ activeFeedArea: city })();
  assert.deepEqual(calls.feedArea, []);
  assert.equal(calls.stale.at(-1), true);
  assert.deepEqual(calls.applied.at(-1).ids, ["kept"]);
});

test("a retry offline keeps the area whose own list is on screen", async () => {
  const { calls, loader } = feed({ kept: { spots: [spot("kept")], area: city }, list: async () => Promise.reject(new Error("offline")) });
  const load = loader({ activeFeedArea: city });
  await load();
  await load(false, true);
  assert.deepEqual(calls.feedArea, [], "never back to nearby with the area's list on screen");
  assert.equal(calls.stale.at(-1), true);
  assert.deepEqual(calls.applied.at(-1).ids, ["kept"]);
});

test("a failed start with nothing to show never deletes a kept list of another place", async () => {
  const { calls, loader } = feed({ kept: { spots: [spot("kept")], area: city }, list: async () => Promise.reject(new Error("offline")) });
  await loader()();
  assert.deepEqual(calls.applied.at(-1).ids, []);
  assert.equal(calls.applied.at(-1).options?.cache, undefined);
});

test("a kept area around the start area shows its posts inside it", () => {
  const corner = area(17.05, 51.12, 1);
  assert.deepEqual(keptListFor({ spots: [spot("in", 17.05, 51.12), spot("out")], area: city }, corner).map((item) => item.id), ["in"]);
});

test("the kept list is stored with its area, and an old entry without one reads as nearby", async () => {
  await writeSpotCache([spot("a")], "test-scope", city);
  const kept = await readSpotCache("test-scope");
  assert.deepEqual(kept.spots.map((item) => item.id), ["a"]);
  assert.deepEqual(kept.area, city);
  await writeSpotCache([spot("b")], "test-scope");
  assert.equal((await readSpotCache("test-scope")).area, null);
  assert.deepEqual(await readSpotCache("missing"), { spots: [], area: null });
});

test("a list is tagged with its own place before it shows, not with the one being asked for", async () => {
  const nearby = deferred();
  const { calls, keptListRef, loader } = feed({ list: (params) => (params.radiusKm ? Promise.resolve([spot("a")]) : nearby.promise) });
  await loader({ activeFeedArea: city })();
  assert.deepEqual(calls.applied.at(-1).keptAs, { keep: true, area: city }, "tagged before it is applied, which may save it");
  const back = loader()();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(keptListRef.current, { keep: true, area: city }, "a like meanwhile saves the area list as the area's");
  nearby.resolve([spot("n")]);
  await back;
  assert.deepEqual(keptListRef.current, { keep: true, area: null });
});

test("a topic or following list is never kept as the surroundings", async () => {
  const { keptListRef, loader } = feed({ list: async () => [spot("t")] });
  await loader({ activeHubId: "meetups" })();
  assert.equal(keptListRef.current.keep, false);
  await loader({ feedFollowingOnly: true, readOnlyGuest: false, currentUserId: "u" })();
  assert.equal(keptListRef.current.keep, false);
});

test("both clients save under the tag of the list on screen", () => {
  const web = read("webapp/src/features/map/controller/useMapState.ts");
  assert.match(web, /const shown = keptListRef\.current;\s*if \(!shown\.keep\) return;/);
  assert.match(web, /writeStoredSpotCache\(own, spotCacheScope, shown\.area\)/);
  assert.match(read("webapp/src/features/map/controller/useFeedController.ts"), /keptListRef: c\.keptListRef/);
  const native = read("src/features/map/MapScreen.tsx");
  assert.match(native, /keptList: keptListRef/);
  assert.match(native, /useSpotFeed\(\{[^)]*keptListRef,/);
});

test("a failed load says whether it reached the server", async () => {
  const kept = { spots: [spot("kept")], area: null };
  const offline = feed({ kept, list: async () => {
    throw new ApiRequestError({ message: "x", status: 0, code: "network_error", retryable: true });
  } });
  await offline.loader()();
  assert.deepEqual(offline.calls.offline, [true]);
  assert.equal(offline.calls.stale.at(-1), true);
  const down = feed({ kept, list: async () => {
    throw new ApiRequestError({ message: "x", status: 503, code: "internal_error", retryable: true });
  } });
  await down.loader()();
  assert.deepEqual(down.calls.offline, [false], "a server error is not a lost connection");
});
