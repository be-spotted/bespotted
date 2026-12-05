import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { createFixSession } = await import("../src/features/map/location/fixSession.ts");
const {
  ANCHOR_MIN_INTERVAL_MS,
  classifyFailure,
  classifyPermission,
  decideFixEffect,
  distanceMeters,
  FEED_ANCHOR_METERS,
  HELD_MAX_AGE_MS,
  hasMovedMeaningfully,
  isValidCoordinate,
  LAST_KNOWN_FALLBACK_MAX_AGE_MS,
  LAST_KNOWN_MAX_ACCURACY_METERS,
  LAST_KNOWN_MAX_AGE_MS,
  LOCATE_TIMEOUT_MS,
  LocationTimeoutError,
  LOCATION_FAILURE_COPY_KEY,
  LOCATION_FAILURE_REASON,
  snapshotAfterMove,
  WATCH_DISTANCE_METERS,
  withTimeout,
} = await import("../src/features/map/location/locationLogic.ts");
const {
  commitFix,
  dropIfStale,
  EMPTY_POSITION,
  feedPositionOf,
  searchBiasOf,
  shareable,
  syncAnchor,
  userPositionOf,
} = await import("../src/features/map/location/locationPosition.ts");
const { LOCATION_COPY } = await import("../src/features/map/location/locationCopy.ts");

const lodz = [19.456, 51.7592];
const nearLodz = [19.4561, 51.7592];
const warsaw = [21.0122, 52.2297];

const view = (overrides = {}) => ({
  centers: [lodz],
  draft: lodz,
  placing: false,
  interactionEpoch: 0,
  ...overrides,
});

test("distanceMeters is metric and symmetric", () => {
  assert.equal(Math.round(distanceMeters(lodz, lodz)), 0);
  const meters = distanceMeters(lodz, nearLodz);
  assert.ok(meters > 6 && meters < 8, `got ${meters}`);
  assert.equal(distanceMeters(lodz, warsaw), distanceMeters(warsaw, lodz));
  assert.ok(distanceMeters(lodz, warsaw) > 100_000);
});

test("small jitter does not count as movement, a real step does", () => {
  assert.equal(hasMovedMeaningfully(lodz, nearLodz, 75), false);
  assert.equal(hasMovedMeaningfully(lodz, [19.4575, 51.7592], 75), true);
  assert.equal(hasMovedMeaningfully(null, lodz, 75), true);
});

test("permission states separate denied from denied forever", () => {
  assert.equal(classifyPermission({ granted: true, canAskAgain: true }), "granted");
  assert.equal(classifyPermission({ granted: false, canAskAgain: true }), "denied");
  assert.equal(classifyPermission({ granted: false }), "denied");
  assert.equal(classifyPermission({ granted: false, canAskAgain: false }), "blocked");
});

test("failures split into timeout and unavailable", () => {
  assert.equal(classifyFailure(new LocationTimeoutError()), "timeout");
  assert.equal(classifyFailure(new Error("Location request timed out")), "timeout");
  assert.equal(
    classifyFailure(Object.assign(new Error("x"), { code: "E_LOCATION_TIMEOUT" })),
    "timeout",
  );
  assert.equal(classifyFailure(new Error("Location is unavailable")), "unavailable");
  assert.equal(classifyFailure("boom"), "unavailable");
});

test("withTimeout rejects a request that never answers and passes real answers", async () => {
  await assert.rejects(
    withTimeout(new Promise(() => {}), 15),
    LocationTimeoutError,
  );
  assert.equal(await withTimeout(Promise.resolve(7), 50), 7);
  await assert.rejects(withTimeout(Promise.reject(new Error("no")), 50), /no/);
});

test("coordinates must be finite, in range and not null island", () => {
  assert.equal(isValidCoordinate(lodz), true);
  assert.equal(isValidCoordinate([Number.NaN, 1]), false);
  assert.equal(isValidCoordinate([190, 1]), false);
  assert.equal(isValidCoordinate([1, 95]), false);
  assert.equal(isValidCoordinate([0, 0]), false);
  assert.equal(isValidCoordinate(null), false);
});

test("the settled limits stay as agreed", () => {
  assert.equal(LAST_KNOWN_MAX_AGE_MS, 120_000);
  assert.equal(LAST_KNOWN_MAX_ACCURACY_METERS, 500);
  assert.equal(LAST_KNOWN_FALLBACK_MAX_AGE_MS, 3_600_000);
  assert.equal(HELD_MAX_AGE_MS, 3_600_000);
  assert.equal(LOCATE_TIMEOUT_MS, 10_000);
  assert.equal(WATCH_DISTANCE_METERS, 75);
  assert.equal(FEED_ANCHOR_METERS, 500);
  assert.equal(ANCHOR_MIN_INTERVAL_MS, 300_000);
});

test("an untouched explicit fresh fix moves the camera, and the draft only while placing", () => {
  assert.deepEqual(decideFixEffect(true, view(), view(), true), {
    moveCamera: true,
    moveDraft: false,
  });
  assert.deepEqual(
    decideFixEffect(true, view({ placing: true }), view({ placing: true }), true),
    { moveCamera: true, moveDraft: true },
  );
});

test("a fix that was not an explicit tap never moves anything", () => {
  const placing = view({ placing: true });
  assert.deepEqual(decideFixEffect(false, placing, placing, true), {
    moveCamera: false,
    moveDraft: false,
  });
});

test("H1: a last known fix never moves the draft, and nothing moves while placing", () => {
  const placing = view({ placing: true });
  assert.deepEqual(decideFixEffect(true, placing, placing, false), {
    moveCamera: false,
    moveDraft: false,
  });
  assert.deepEqual(decideFixEffect(true, view(), view(), false), {
    moveCamera: true,
    moveDraft: false,
  });
});

test("H1: interim and fallback fixes leave the pin, the fresh fix moves it", () => {
  const session = createFixSession(view({ placing: true }));
  const now = view({ placing: true });
  assert.equal(session.apply(now, nearLodz, false).moveDraft, false);
  assert.equal(session.apply(now, nearLodz, false).moveCamera, false);
  assert.deepEqual(session.apply(now, nearLodz, true), {
    moveCamera: true,
    moveDraft: true,
  });
});

test("Next cancels the wait, and Back inside the window does not revive it", () => {
  const started = view({ placing: true, interactionEpoch: 3 });
  const next = view({ placing: false, interactionEpoch: 4 });
  const back = view({ placing: true, interactionEpoch: 5 });
  assert.equal(decideFixEffect(true, started, next, true).moveCamera, false);
  assert.equal(decideFixEffect(true, started, back, true).moveDraft, false);
});

test("a late fix does not move the draft after the pin was dragged or tapped", () => {
  const started = view({ placing: true });
  const dragged = view({ placing: true, draft: warsaw, centers: [warsaw] });
  assert.deepEqual(decideFixEffect(true, started, dragged, true), {
    moveCamera: false,
    moveDraft: false,
  });
  const tapped = view({ placing: true, draft: [19.47, 51.77] });
  assert.equal(decideFixEffect(true, started, tapped, true).moveDraft, false);
  assert.equal(decideFixEffect(true, started, tapped, true).moveCamera, false);
});

test("a fix requested before placing began does not teleport the new draft", () => {
  assert.deepEqual(
    decideFixEffect(true, view(), view({ placing: true }), true),
    { moveCamera: false, moveDraft: false },
  );
});

test("a late fix does not move the camera after a gesture or a moved map", () => {
  assert.equal(
    decideFixEffect(true, view(), view({ interactionEpoch: 1 }), true).moveCamera,
    false,
  );
  assert.equal(
    decideFixEffect(true, view(), view({ centers: [warsaw] }), true).moveCamera,
    false,
  );
});

test("H2: after our own move, a spot opened or a camera sent elsewhere still cancels", () => {
  const session = createFixSession(view());
  assert.equal(session.apply(view(), nearLodz, false).moveCamera, true);

  const lagging = view({ centers: [lodz] });
  const arrived = view({ centers: [nearLodz] });
  assert.equal(session.isStale(lagging), false);
  assert.equal(session.isStale(arrived), false);

  assert.equal(session.isStale(view({ centers: [warsaw] })), true);
  assert.equal(session.isStale(view({ interactionEpoch: 1 })), true);
  assert.equal(session.apply(view({ centers: [warsaw] }), nearLodz, true).moveCamera, false);
  assert.equal(session.apply(view({ interactionEpoch: 1 }), nearLodz, true).moveCamera, false);
});

test("snapshotAfterMove keeps old and new centre and moves the draft reference", () => {
  const next = snapshotAfterMove(view({ placing: true }), nearLodz, {
    moveCamera: true,
    moveDraft: true,
  });
  assert.deepEqual(next.centers, [lodz, nearLodz]);
  assert.deepEqual(next.draft, nearLodz);
});

test("M1: a second tap re-arms the request so the next fix may move the camera", () => {
  const session = createFixSession(view());
  const panned = view({ interactionEpoch: 1, centers: [warsaw] });
  assert.equal(session.apply(panned, nearLodz, false).moveCamera, false);
  session.rearm(panned);
  assert.equal(session.apply(panned, nearLodz, true).moveCamera, true);
});

const T0 = 1_700_000_000_000;
const fix = (coordinate, timestamp = T0) => ({ coordinate, timestamp });
const silent = (extra = {}) => ({ exact: false, force: false, now: T0, feedScrolled: false, ...extra });
const tap = (extra = {}) => ({ exact: true, force: true, now: T0, feedScrolled: false, ...extra });

test("silent positions are rounded for sharing, tapped ones stay exact", () => {
  const exactCoordinate = [19.456123, 51.759246];
  assert.deepEqual(shareable(exactCoordinate, false), [19.456, 51.759]);
  assert.deepEqual(shareable(exactCoordinate, true), exactCoordinate);

  const quiet = commitFix(EMPTY_POSITION, fix(exactCoordinate), silent());
  assert.deepEqual(userPositionOf(quiet), exactCoordinate);
  assert.deepEqual(feedPositionOf(quiet), [19.456, 51.759]);
  assert.deepEqual(searchBiasOf(quiet), [19.456, 51.759]);

  const tapped = commitFix(EMPTY_POSITION, fix(exactCoordinate), tap());
  assert.deepEqual(feedPositionOf(tapped), exactCoordinate);
  assert.deepEqual(searchBiasOf(tapped), exactCoordinate);
});

test("an older fix cannot overwrite a newer one", () => {
  const newer = commitFix(EMPTY_POSITION, fix(warsaw, T0 + 5000), silent());
  const after = commitFix(newer, fix(lodz, T0), silent());
  assert.equal(after, newer);
});

test("the 75 m filter holds for silent fixes but not for a fresh tap fix", () => {
  const first = commitFix(EMPTY_POSITION, fix(lodz), silent());
  const jitter = commitFix(first, fix(nearLodz, T0 + 1000), silent());
  assert.equal(userPositionOf(jitter), userPositionOf(first));
  assert.equal(jitter.held.fixedAt, T0 + 1000);

  const fresh = commitFix(first, fix(nearLodz, T0 + 2000), tap());
  assert.deepEqual(userPositionOf(fresh), nearLodz);
});

test("the feed anchor needs 500 m, 5 min and a feed at the top", () => {
  const far = [19.47, 51.7592];
  const first = commitFix(EMPTY_POSITION, fix(lodz), silent());
  const anchor = first.anchor;

  const tooSoon = commitFix(first, fix(far, T0 + 1000), silent({ now: T0 + 60_000 }));
  assert.equal(tooSoon.anchor, anchor);

  const scrolled = commitFix(
    first,
    fix(far, T0 + 1000),
    silent({ now: T0 + 400_000, feedScrolled: true }),
  );
  assert.equal(scrolled.anchor, anchor);

  const adopted = commitFix(first, fix(far, T0 + 1000), silent({ now: T0 + 400_000 }));
  assert.notEqual(adopted.anchor, anchor);
  assert.deepEqual(userPositionOf(adopted), far);

  const near = commitFix(first, fix([19.4575, 51.7592], T0 + 1000), silent({ now: T0 + 400_000 }));
  assert.equal(near.anchor, anchor);
});

test("a tap or refresh moves the anchor at once once the person is 100 m away", () => {
  const first = commitFix(EMPTY_POSITION, fix(lodz), silent());
  const tapped = commitFix(first, fix([19.4575, 51.7592], T0 + 10), tap({ now: T0 + 10 }));
  assert.notEqual(tapped.anchor, first.anchor);
  const held = commitFix(first, fix([19.4561, 51.7592], T0 + 10), silent());
  assert.equal(syncAnchor(held, T0 + 20), held);
  const moved = { ...held, held: { ...held.held, position: [19.459, 51.7592] } };
  assert.notEqual(syncAnchor(moved, T0 + 20).anchor, moved.anchor);
});

test("M3: clearing access removes the position and the anchor", () => {
  const state = commitFix(EMPTY_POSITION, fix(lodz), silent());
  assert.ok(userPositionOf(state) && feedPositionOf(state) && searchBiasOf(state));
  assert.equal(userPositionOf(EMPTY_POSITION), null);
  assert.equal(feedPositionOf(EMPTY_POSITION), null);
  assert.equal(searchBiasOf(EMPTY_POSITION), null);
});

test("a held position older than one hour is dropped, a younger one stays", () => {
  const state = commitFix(EMPTY_POSITION, fix(lodz, T0), silent());
  assert.equal(dropIfStale(state, T0 + HELD_MAX_AGE_MS), state);
  assert.equal(dropIfStale(state, T0 + HELD_MAX_AGE_MS + 1), EMPTY_POSITION);
});

test("every failure has a reason and Polish and English copy", () => {
  for (const [failure, key] of Object.entries(LOCATION_FAILURE_COPY_KEY)) {
    assert.ok(LOCATION_FAILURE_REASON[failure]);
    for (const language of ["pl", "en"]) {
      assert.equal(typeof LOCATION_COPY[language][key], "string", `${language}.${key}`);
      assert.notEqual(LOCATION_COPY[language][key].trim(), "");
    }
  }
  assert.deepEqual(
    Object.keys(LOCATION_COPY.pl).sort(),
    Object.keys(LOCATION_COPY.en).sort(),
  );
  for (const language of ["pl", "en"]) {
    for (const text of Object.values(LOCATION_COPY[language])) {
      assert.notEqual(text.trim(), "");
      assert.doesNotMatch(text, /[\u2013\u2014]/);
    }
  }
});

test("a gesture cancels a pending fix when it starts, on both apps", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.match(
    read("src/features/map/view/MapLayerSection.tsx"),
    /onRegionWillChange=\{\(event\) => \{\s+if \(event\.nativeEvent\.userInteraction\) noteLocationInteraction\(\);/,
  );
  assert.match(
    read("webapp/src/features/map/controller/useLocationController.ts"),
    /centers: \[center\(\)\], interactionEpoch: epochRef\.current \}\);[\s\S]+view\(\),\s+true,/,
  );
});

