import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/location-hook/loader.mjs", import.meta.url);

const { createRoot } = await import("./support/location-hook/react.mjs");
const { control, resetControl } = await import("./support/location-hook/expo-location.mjs");
const { AppState } = await import("./support/location-hook/react-native.mjs");
const { useCurrentLocation } = await import("../src/features/map/location/useCurrentLocation.ts");
const { LOCATION_COPY } = await import("../src/features/map/location/locationCopy.ts");

const tick = async (rounds = 8) => {
  for (let i = 0; i < rounds; i += 1) await new Promise((resolve) => setImmediate(resolve));
};
const location = (coordinate, ageMs = 0) => ({
  coords: { longitude: coordinate[0], latitude: coordinate[1] },
  timestamp: Date.now() - ageMs,
});
const northOf = (coordinate, meters) => [coordinate[0], coordinate[1] + meters / 111000];

const LODZ = [19.456, 51.7592];
const NEAR_LODZ = [19.48, 51.77];
const WARSAW = [21.0122, 52.2297];
const EXACT = [19.45678, 51.75923];

function mount(view = {}) {
  const state = {
    center: [19, 52],
    draft: [19, 52],
    placing: false,
    sheet: false,
    scrolled: false,
    fixes: [],
    snacks: [],
    tracks: [],
    ...view,
  };
  const root = createRoot(() =>
    useCurrentLocation({
      center: state.center,
      draftCoordinate: state.draft,
      placing: state.placing,
      sheetOpen: state.sheet,
      copy: LOCATION_COPY.en,
      track: (name, props) => state.tracks.push([name, props]),
      setSnack: (message) => state.snacks.push(message),
      isFeedScrolled: () => state.scrolled,
      onExplicitFix: (coordinate, { moveDraft }) => {
        state.fixes.push({ coordinate, moveDraft });
        state.center = coordinate;
        if (moveDraft) state.draft = coordinate;
      },
    }),
  );
  root.render();
  state.root = root;
  state.hook = () => root.out;
  state.set = (change) => {
    Object.assign(state, change);
    root.render();
  };
  state.answerFresh = (coordinate) => control.pendingCurrent.shift().resolve(location(coordinate));
  state.failFresh = () => control.pendingCurrent.shift().reject(new Error("nope"));
  return state;
}

// The mount-time silent fix has no last known position to use, so it asks for
// a current one; this answers it with a failure and leaves a clean slate.
async function settle(state) {
  await tick();
  for (const pending of control.pendingCurrent.splice(0)) pending.reject(new Error("silent"));
  await tick();
  state.fixes.length = 0;
}

function scenario(name, run) {
  test(name, async () => {
    resetControl();
    AppState.currentState = "active";
    const opened = [];
    const open = (view) => {
      const state = mount(view);
      opened.push(state);
      return state;
    };
    try {
      await run(open);
    } finally {
      for (const pending of control.pendingCurrent.splice(0)) pending.reject(new Error("end"));
      for (const state of opened) state.root.unmount();
    }
  });
}

scenario("an interim last known fix never places a post while the pin is being placed", async (open) => {
  control.lastKnown = () => location(LODZ, 60_000);
  const s = open({ placing: true, center: WARSAW, draft: WARSAW });
  await settle(s);
  const request = s.hook().locate();
  await tick();
  assert.equal(s.fixes.length, 0);
  assert.deepEqual(s.draft, WARSAW);
  s.answerFresh(NEAR_LODZ);
  await request;
  assert.equal(s.fixes.length, 1);
  assert.equal(s.fixes[0].moveDraft, true);
  assert.deepEqual(s.draft, NEAR_LODZ);
});

scenario("placing, last known held, fresh fix fails: pin untouched and the error is shown", async (open) => {
  control.lastKnown = () => location(LODZ, 60_000);
  const s = open({ placing: true, center: WARSAW, draft: WARSAW });
  await settle(s);
  const request = s.hook().locate();
  await tick();
  s.failFresh();
  await request;
  await tick();
  assert.equal(s.fixes.length, 0);
  assert.deepEqual(s.draft, WARSAW);
  assert.equal(s.hook().status, "unavailable");
  assert.deepEqual(s.snacks, [LOCATION_COPY.en.locationUnavailable]);
});

scenario("the pin is placed by a fresh fix even when it is next to the interim one", async (open) => {
  control.lastKnown = () => location(LODZ, 30_000);
  const s = open({ center: WARSAW, draft: WARSAW });
  await settle(s);
  const request = s.hook().locate();
  await tick();
  assert.equal(s.fixes.length, 1);
  s.hook().noteInteraction();
  s.set({ placing: true, center: WARSAW, draft: WARSAW });
  await tick();
  void s.hook().locate();
  await tick();
  s.answerFresh(northOf(LODZ, 10));
  await request;
  assert.equal(s.fixes.length, 2);
  assert.equal(s.fixes[1].moveDraft, true);
});

scenario("a second tap on a hung request re-arms it after the person moved the map", async (open) => {
  control.lastKnown = () => location(LODZ, 30_000);
  const s = open({ center: WARSAW, draft: WARSAW });
  await settle(s);
  const request = s.hook().locate();
  await tick();
  s.hook().noteInteraction();
  s.set({ center: NEAR_LODZ });
  const before = s.fixes.length;
  void s.hook().locate();
  await tick();
  assert.equal(s.fixes.length, before + 1);
  s.answerFresh(northOf(LODZ, 500));
  await request;
  assert.equal(s.fixes.length, before + 2);
});

scenario("a gesture after the tap cancels the fresh fix even if the map ends where it began", async (open) => {
  const s = open({ center: WARSAW, draft: WARSAW });
  await settle(s);
  const request = s.hook().locate();
  await tick();
  s.hook().noteInteraction();
  s.set({ center: [...WARSAW] });
  await tick();
  s.answerFresh(NEAR_LODZ);
  await request;
  assert.equal(s.fixes.length, 0);
  assert.equal(s.hook().status, "ok");
});

scenario("opening a sheet after the tap cancels the fix, a sheet open at the tap does not", async (open) => {
  const cancelled = open({ center: WARSAW, draft: WARSAW });
  await settle(cancelled);
  let request = cancelled.hook().locate();
  await tick();
  cancelled.set({ sheet: true });
  await tick();
  cancelled.answerFresh(NEAR_LODZ);
  await request;
  assert.equal(cancelled.fixes.length, 0);
  cancelled.set({ sheet: false });
  await tick();
  request = cancelled.hook().locate();
  await tick();
  cancelled.answerFresh(LODZ);
  await request;
  assert.deepEqual(cancelled.fixes.at(-1)?.coordinate, LODZ);

  const alreadyOpen = open({ center: WARSAW, draft: WARSAW, sheet: true });
  await settle(alreadyOpen);
  request = alreadyOpen.hook().locate();
  await tick();
  alreadyOpen.answerFresh(NEAR_LODZ);
  await request;
  assert.equal(alreadyOpen.fixes.length, 1);
});

scenario("a fresh fix that fails falls back to an older last known position and says it is approximate", async (open) => {
  control.lastKnown = ({ maxAge }) => (maxAge > 120_000 ? location(EXACT, 600_000) : null);
  const s = open({ center: WARSAW, draft: WARSAW });
  await settle(s);
  const request = s.hook().locate();
  await tick();
  s.failFresh();
  await request;
  await tick();
  assert.equal(s.fixes.length, 1);
  assert.equal(s.fixes[0].moveDraft, false);
  assert.equal(s.hook().status, "ok");
  assert.deepEqual(s.snacks, [LOCATION_COPY.en.locationApproximate]);
  assert.deepEqual(s.hook().userPosition, EXACT);
  assert.deepEqual(s.hook().searchBias, EXACT);
});

scenario("re-rendering with equal values during a request does not cancel it", async (open) => {
  const s = open({ center: WARSAW, draft: WARSAW });
  await settle(s);
  const request = s.hook().locate();
  await tick();
  s.set({ center: [...WARSAW] });
  s.set({ draft: [...WARSAW] });
  await tick();
  s.answerFresh(NEAR_LODZ);
  await request;
  assert.equal(s.fixes.length, 1);
});

scenario("the silent startup fix is rounded for requests and exact for the dot", async (open) => {
  control.lastKnown = () => location(EXACT, 1000);
  const s = open();
  await tick();
  const hook = s.hook();
  assert.deepEqual(hook.userPosition, EXACT);
  assert.deepEqual(hook.feedPosition, [19.457, 51.759]);
  assert.deepEqual(hook.searchBias, [19.457, 51.759]);
});

scenario("a watch fix is rounded, and after a tap the exact fix survives jitter but not a move", async (open) => {
  const s = open({ center: WARSAW, draft: WARSAW });
  await settle(s);
  const request = s.hook().locate();
  await tick();
  s.answerFresh(EXACT);
  await request;
  await tick();
  assert.deepEqual(s.hook().feedPosition, EXACT);
  assert.deepEqual(s.hook().searchBias, EXACT);

  control.watchers[0](location(northOf(EXACT, 10)));
  await tick();
  assert.deepEqual(s.hook().searchBias, EXACT);

  control.watchers[0](location([19.49999, 51.77777]));
  await tick();
  assert.deepEqual(s.hook().searchBias, [19.5, 51.778]);
  assert.deepEqual(s.hook().userPosition, [19.49999, 51.77777]);
  assert.deepEqual(s.hook().feedPosition, EXACT);
  assert.equal(s.fixes.length, 1);
});

scenario("watch and startup fixes never move the camera or the pin while placing", async (open) => {
  control.lastKnown = () => location(LODZ, 1000);
  const s = open({ placing: true, center: WARSAW, draft: WARSAW });
  await tick();
  assert.equal(control.watchers.length, 1);
  control.watchers[0](location(NEAR_LODZ));
  await tick();
  assert.equal(s.fixes.length, 0);
  assert.deepEqual(s.draft, WARSAW);
});

scenario("access withdrawn while backgrounded clears the position once on return", async (open) => {
  control.lastKnown = () => location(LODZ, 1000);
  const s = open();
  await tick(12);
  assert.ok(s.hook().feedPosition);
  assert.equal(control.watchers.length, 1);

  AppState.emit("background");
  await tick();
  assert.equal(control.watchers.length, 0);
  control.permission = { granted: false, canAskAgain: true };
  AppState.emit("active");
  await tick(12);
  assert.equal(s.hook().feedPosition, null);
  assert.equal(s.hook().userPosition, null);
  assert.equal(s.hook().searchBias, null);

  const renders = s.root.renders;
  await tick(12);
  assert.equal(s.root.renders, renders);
  assert.equal(control.calls.permissionRequests, 0);
  assert.equal(control.watchers.length, 0);
});

scenario("denied at launch is ready at once, never prompts and never watches", async (open) => {
  control.permission = { granted: false, canAskAgain: true };
  const startedAt = Date.now();
  const s = open();
  await tick(12);
  assert.equal(s.hook().ready, true);
  assert.ok(Date.now() - startedAt < 500);
  assert.equal(control.calls.permissionRequests, 0);
  assert.equal(s.hook().feedPosition, null);
  assert.equal(control.watchers.length, 0);
});

scenario("a denied tap clears the position and shows the denied status", async (open) => {
  control.lastKnown = () => location(LODZ, 1000);
  const s = open();
  await tick(12);
  assert.ok(s.hook().feedPosition);
  control.permission = { granted: false, canAskAgain: true };
  await s.hook().locate();
  await tick();
  assert.equal(s.hook().status, "denied");
  assert.equal(s.hook().feedPosition, null);
  assert.equal(control.calls.permissionRequests, 1);
});
