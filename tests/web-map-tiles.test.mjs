import assert from "node:assert/strict";
import test from "node:test";

// Loaded by URL so the mobile type check, which has no DOM, does not follow
// the import into browser-only web code.
const load = (file) => import(new URL(`../webapp/src/features/map/${file}`, import.meta.url).href);

const fakeWindow = () => {
  const timers = [];
  const listeners = {};
  const sweeps = [];
  const page = { visibilityState: "visible", listeners: {} };
  globalThis.document = {
    get visibilityState() {
      return page.visibilityState;
    },
    addEventListener: (type, listener) => (page.listeners[type] = listener),
    removeEventListener: (type) => delete page.listeners[type],
  };
  globalThis.window = {
    setTimeout: (run, delay) => timers.push({ run, delay }) - 1,
    clearTimeout: () => undefined,
    setInterval: (run, delay) => sweeps.push({ run, delay }) - 1,
    clearInterval: () => undefined,
    addEventListener: (type, listener) => (listeners[type] = listener),
    removeEventListener: (type) => delete listeners[type],
    localStorage: (() => {
      const items = new Map();
      return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) };
    })(),
  };
  return { timers, listeners, sweeps, page };
};

const fakeMap = () => {
  const handlers = {};
  const refreshed = [];
  return {
    handlers,
    refreshed,
    on: (type, handler) => (handlers[type] = handler),
    once: (type, handler) => (handlers[`once:${type}`] = handler),
    getSource: (id) => (id === "openmaptiles" ? {} : undefined),
    refreshTiles: (sourceId, tiles) => refreshed.push([sourceId, ...tiles.map(({ z, x, y }) => `${z}/${x}/${y}`)]),
  };
};

const tileError = (z, x, y, sourceId = "openmaptiles") => ({ sourceId, tile: { tileID: { canonical: { z, x, y } } } });

test("a tile that failed to load is asked for again, with a growing delay and a limit", async () => {
  const { timers } = fakeWindow();
  const { retryFailedTiles } = await load("tileRetry.ts");
  const map = fakeMap();
  retryFailedTiles(map);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    map.handlers.error(tileError(13, 4484, 2738));
    timers.at(-1)?.run();
  }
  assert.deepEqual(timers.map((timer) => timer.delay), [400, 1500, 5000, 15000]);
  assert.equal(map.refreshed.length >= 4, true);
  assert.deepEqual(map.refreshed[0], ["openmaptiles", "13/4484/2738"]);
});

test("style errors and removed sources are not retried as tiles", async () => {
  const { timers } = fakeWindow();
  const { retryFailedTiles } = await load("tileRetry.ts");
  const map = fakeMap();
  retryFailedTiles(map);
  map.handlers.error({ error: new Error("sprite") });
  assert.equal(timers.length, 0);
  map.handlers.error(tileError(13, 1, 1, "gone"));
  timers[0].run();
  assert.deepEqual(map.refreshed, []);
});

test("coming back online asks again for every failed tile", async () => {
  const { listeners } = fakeWindow();
  const { retryFailedTiles } = await load("tileRetry.ts");
  const map = fakeMap();
  retryFailedTiles(map);
  map.handlers.error(tileError(13, 1, 1));
  map.handlers.error(tileError(13, 2, 1));
  listeners.online();
  assert.deepEqual(map.refreshed, [["openmaptiles", "13/1/1"], ["openmaptiles", "13/2/1"]]);
  listeners.online();
  assert.equal(map.refreshed.length, 2);
});

test("a tile still failing after the quick retries is asked for calmly until it loads", async () => {
  const { timers, sweeps, page } = fakeWindow();
  const { retryFailedTiles } = await load("tileRetry.ts");
  const map = fakeMap();
  retryFailedTiles(map);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    map.handlers.error(tileError(13, 1, 1));
    timers.at(-1)?.run();
  }
  const quick = map.refreshed.length;
  assert.equal(sweeps[0].delay, 30_000);
  sweeps[0].run();
  assert.equal(map.refreshed.length, quick + 1);
  page.visibilityState = "hidden";
  sweeps[0].run();
  assert.equal(map.refreshed.length, quick + 1);
  page.visibilityState = "visible";
  page.listeners.visibilitychange();
  map.handlers.moveend();
  assert.equal(map.refreshed.length, quick + 3);
  map.handlers.data(tileError(13, 1, 1));
  sweeps[0].run();
  map.handlers.moveend();
  assert.equal(map.refreshed.length, quick + 3);
});

test("the fetched map style carries its tile URLs, attribution and survives storage", async () => {
  fakeWindow();
  const { fetchMapStyle, readStoredMapStyle, storeMapStyle } = await load("mapStyleSource.ts");
  const responses = {
    "https://tiles.example/styles/dark": {
      version: 8,
      sources: {
        openmaptiles: { type: "vector", url: "https://tiles.example/planet" },
        shaded: { type: "raster", tiles: ["https://tiles.example/ne/{z}/{x}/{y}.png"] },
      },
      layers: [{ id: "background", type: "background" }],
    },
    "https://tiles.example/planet": {
      tiles: ["https://tiles.example/planet/v1/{z}/{x}/{y}.pbf"],
      minzoom: 0,
      maxzoom: 14,
      attribution: "OpenStreetMap",
      vector_layers: [{ id: "water" }],
    },
  };
  globalThis.fetch = async (url) => ({ ok: url in responses, json: async () => structuredClone(responses[url]) });
  const style = await fetchMapStyle("https://tiles.example/styles/dark");
  assert.deepEqual(style.sources.openmaptiles, {
    type: "vector",
    tiles: ["https://tiles.example/planet/v1/{z}/{x}/{y}.pbf"],
    minzoom: 0,
    maxzoom: 14,
    attribution: "OpenStreetMap",
  });
  assert.equal(style.sources.shaded.type, "raster");
  storeMapStyle("bespotted-dark", style);
  assert.deepEqual(readStoredMapStyle("bespotted-dark"), style);
  assert.equal(readStoredMapStyle("bespotted-liberty"), null);

  delete responses["https://tiles.example/planet"];
  const withoutIndex = await fetchMapStyle("https://tiles.example/styles/dark");
  assert.equal(withoutIndex.sources.openmaptiles.url, "https://tiles.example/planet");
  assert.equal(await fetchMapStyle("https://tiles.example/styles/missing"), null);
});
