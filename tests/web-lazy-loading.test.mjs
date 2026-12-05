import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const web = (file) => new URL(`../webapp/src/${file}`, import.meta.url).href;
const { lazyComponent } = await import(web("lib/lazyComponent.ts"));
const { prefetchWhenIdle } = await import(web("lib/idlePrefetch.ts"));
const waiting = await import(web("features/map/waitingMapControls.ts"));
const { waitingControls } = waiting;

test("a lazy component downloads once and is ready after", async () => {
  let loads = 0;
  const Component = () => null;
  const lazy = lazyComponent(async () => {
    loads += 1;
    return Component;
  });
  assert.equal(lazy.loaded(), null);
  const [first, second] = await Promise.all([lazy.preload(), lazy.preload()]);
  assert.equal(first, Component);
  assert.equal(second, Component);
  assert.equal(loads, 1);
  assert.equal(lazy.loaded(), Component);
});

test("a failed download is tried again the next time", async () => {
  let attempt = 0;
  const lazy = lazyComponent(async () => {
    attempt += 1;
    if (attempt === 1) throw new Error("offline");
    return () => null;
  });
  await assert.rejects(lazy.preload());
  assert.equal(lazy.loaded(), null);
  await lazy.preload();
  assert.equal(attempt, 2);
  assert.notEqual(lazy.loaded(), null);
});

function fakeWindow() {
  const listeners = new Map();
  let idle = null;
  globalThis.window = {
    requestIdleCallback: (callback) => {
      idle = callback;
      return 1;
    },
    cancelIdleCallback: () => {
      idle = null;
    },
    addEventListener: (name, listener) => listeners.set(name, listener),
    removeEventListener: (name) => listeners.delete(name),
  };
  return { idle: () => idle?.(), fire: (name) => listeners.get(name)?.(), listeners };
}

test("prefetch runs once, when idle", () => {
  const page = fakeWindow();
  let runs = 0;
  prefetchWhenIdle(() => (runs += 1));
  page.idle();
  page.fire("pointerdown");
  assert.equal(runs, 1);
  assert.equal(page.listeners.size, 0);
});

test("prefetch runs at the first tap, before the browser is idle", () => {
  const page = fakeWindow();
  let runs = 0;
  prefetchWhenIdle(() => (runs += 1));
  page.fire("pointerdown");
  page.idle();
  assert.equal(runs, 1);
});

test("a cancelled prefetch never runs", () => {
  const page = fakeWindow();
  let runs = 0;
  const cancel = prefetchWhenIdle(() => (runs += 1));
  cancel();
  page.idle();
  page.fire("keydown");
  assert.equal(runs, 0);
});

function fakeMap() {
  const calls = [];
  const moveEnd = new Set();
  const map = {
    flyTo: (options) => calls.push(["fly", options]),
    jumpTo: (camera) => calls.push(["jump", camera]),
    getZoom: () => 9,
    getCamera: () => ({ center: [1, 2], zoom: 9, bearing: 0, pitch: 0 }),
    isMoving: () => false,
    onMoveEnd: (callback) => {
      moveEnd.add(callback);
      return () => moveEnd.delete(callback);
    },
  };
  return { map, calls, moveEnd };
}

test("camera requests made before the map exists land where the map starts", () => {
  const waiting = waitingControls({ center: [17, 51], zoom: 13 }, () => null);
  const early = waiting.controls;
  assert.equal(early.getZoom(), 13);
  assert.equal(early.getCamera(), null);
  early.flyTo({ center: [17, 51], zoom: 15, duration: 500, offset: [0, -40] });
  early.flyTo({ center: [17.1, 51.1], zoom: 16, duration: 500 });
  const { map, calls } = fakeMap();
  waiting.adopt(() => map);
  assert.deepEqual(calls, [["fly", { center: [17.1, 51.1], zoom: 16, duration: 0, fly: false }]]);
});

test("controls kept from before the map exists reach the map after it arrives", () => {
  const waiting = waitingControls({ center: [17, 51], zoom: 13 }, () => null);
  const kept = waiting.controls;
  let ends = 0;
  const stop = kept.onMoveEnd(() => (ends += 1));
  const { map, calls, moveEnd } = fakeMap();
  waiting.adopt(() => map);
  assert.equal(moveEnd.size, 1);
  [...moveEnd][0]();
  assert.equal(ends, 1);
  assert.deepEqual(kept.getCamera(), { center: [1, 2], zoom: 9, bearing: 0, pitch: 0 });
  kept.jumpTo({ center: [3, 4], zoom: 10, bearing: 0, pitch: 0 });
  assert.deepEqual(calls, [["jump", { center: [3, 4], zoom: 10, bearing: 0, pitch: 0 }]]);
  stop();
  assert.equal(moveEnd.size, 0);
});

test("the cameras to get tiles for reach the map once it exists", () => {
  const waiting = waitingControls({ center: [17, 51], zoom: 13 }, () => null);
  const camera = { center: [17.1, 51.1], zoom: 16.2, offset: [0, -100] };
  waiting.controls.loadTilesAhead([{ ...camera, center: [17, 51] }]);
  waiting.controls.loadTilesAhead([camera]);
  const { map } = fakeMap();
  const asked = [];
  map.loadTilesAhead = (cameras) => asked.push(cameras);
  waiting.adopt(() => map);
  assert.deepEqual(asked, [[camera]]);
  waiting.controls.loadTilesAhead([]);
  assert.deepEqual(asked, [[camera], []]);
});

test("the waiting controls never forward to themselves", () => {
  const waiting = waitingControls({ center: [17, 51], zoom: 13 }, () => null);
  waiting.adopt(() => waiting.controls);
  assert.equal(waiting.controls.getZoom(), 13);
  assert.doesNotThrow(() => waiting.controls.flyTo({ center: [1, 1] }));
});

test("before the map exists the visible area is the one the map will start with", () => {
  const { boundsAt } = waiting;
  const box = boundsAt({ center: [17.0617, 51.1079], zoom: 13 }, [390, 844]);
  assert.ok(Math.abs((box.west + box.east) / 2 - 17.0617) < 1e-9);
  assert.ok(box.north > 51.1079 && box.south < 51.1079);
  assert.ok(Math.abs(box.east - box.west - (390 / (512 * 2 ** 13)) * 360) < 1e-9);
  const sized = waitingControls({ center: [17.0617, 51.1079], zoom: 13 }, () => [390, 844]);
  assert.deepEqual(sized.controls.getVisibleArea().center, [17.062, 51.108]);
  const unsized = waitingControls({ center: [17.0617, 51.1079], zoom: 13 }, () => null);
  assert.equal(unsized.controls.getVisibleArea(), null);
  sized.controls.flyTo({ center: [10, 50] });
  assert.equal(sized.controls.getVisibleArea(), null);
});

const { reloadOnce } = await import(web("lib/chunkRecovery.ts"));

test("a failed file reloads the page once, never in a loop", () => {
  const session = new Map();
  let reloads = 0;
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => session.get(key) ?? null,
      setItem: (key, value) => session.set(key, String(value)),
    },
    location: { reload: () => (reloads += 1) },
  };
  assert.equal(reloadOnce(), true);
  assert.equal(reloadOnce(), false, "the reloaded page does not reload again");
  assert.equal(reloads, 1);
  session.set("bespotted.chunk-reload-at", String(Date.now() - 10 * 60 * 1000));
  assert.equal(reloadOnce(), true, "a later deploy may reload again");
  assert.equal(reloads, 2);
});
