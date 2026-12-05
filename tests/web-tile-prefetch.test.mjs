import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const load = (file) => import(new URL(`../webapp/src/features/map/${file}`, import.meta.url).href);

const openFreeMap = { minzoom: 0, maxzoom: 14, tileSize: 512 };

test("the tile zoom follows the map zoom and stops at the source's last zoom", async () => {
  const { tileZoomFor } = await load("tileCover.ts");
  assert.equal(tileZoomFor(13.7, openFreeMap), 13);
  assert.equal(tileZoomFor(17, openFreeMap), 14);
  assert.equal(tileZoomFor(13.7, { ...openFreeMap, tileSize: 256 }), 14);
  assert.equal(tileZoomFor(3, { ...openFreeMap, minzoom: 5 }), null);
});

test("the cover of a view holds the tile under its middle first and grows with the margin", async () => {
  const { coverTiles } = await load("tileCover.ts");
  // PWR is in tile 13/4484/2738, one of the four the production map loads there.
  const view = { lng: 17.0617, lat: 51.1079, zoom: 13, width: 393, height: 852 };
  const tight = coverTiles(view, 13, 0);
  assert.deepEqual(tight[0], { z: 13, x: 4484, y: 2738 });
  assert.equal(tight.length, 6);
  const ring = coverTiles(view, 13, 426);
  assert.equal(ring.length > tight.length, true);
  for (const tile of tight) assert.equal(ring.some((other) => other.x === tile.x && other.y === tile.y), true);
});

test("padding moves the cover toward the element's middle", async () => {
  const { coverTiles } = await load("tileCover.ts");
  const view = { lng: 17.0617, lat: 51.1079, zoom: 14.5, width: 400, height: 800 };
  const centered = coverTiles(view, 14, 0);
  // The camera point drawn 2000 px below the middle: the middle is far north.
  const shifted = coverTiles({ ...view, shiftY: 2000 }, 14, 0);
  assert.equal(Math.max(...shifted.map((tile) => tile.y)) < Math.min(...centered.map((tile) => tile.y)), true);
});

test("tiles wrap around the antimeridian and stop at the poles", async () => {
  const { coverTiles } = await load("tileCover.ts");
  const tiles = coverTiles({ lng: 179.99, lat: 84.9, zoom: 3, width: 800, height: 800 }, 3, 0);
  assert.equal(tiles.every((tile) => tile.x >= 0 && tile.x < 8 && tile.y >= 0 && tile.y < 8), true);
  assert.equal(tiles.some((tile) => tile.x === 0), true);
  assert.equal(tiles.some((tile) => tile.x === 7), true);
});

test("a tile URL is the one maplibre asks for, and needs every placeholder filled", async () => {
  const { tileUrl } = await load("tileCover.ts");
  const tile = { z: 13, x: 4484, y: 2739 };
  assert.equal(tileUrl(["https://t/planet/v/{z}/{x}/{y}.pbf"], tile), "https://t/planet/v/13/4484/2739.pbf");
  // maplibre spreads tiles over hosts by (x + y) % hosts and flips y for TMS.
  assert.equal(tileUrl(["https://a/{z}/{x}/{y}", "https://b/{z}/{x}/{y}"], tile), "https://b/13/4484/2739");
  assert.equal(tileUrl(["https://t/{z}/{x}/{y}"], tile, "tms"), `https://t/13/4484/${2 ** 13 - 2739 - 1}`);
  assert.equal(tileUrl(["https://t/{z}/{x}/{y}@{ratio}x.png"], tile), null);
});

test("a rotated view covers its turned rectangle", async () => {
  const { coverTiles } = await load("tileCover.ts");
  const view = { lng: 17.0617, lat: 51.1079, zoom: 14.5, width: 300, height: 1400 };
  const span = (tiles, key) => Math.max(...tiles.map((tile) => tile[key])) - Math.min(...tiles.map((tile) => tile[key]));
  const upright = coverTiles(view, 14, 0);
  const turned = coverTiles({ ...view, bearing: 90 }, 14, 0);
  assert.equal(span(upright, "y") > span(upright, "x"), true);
  assert.equal(span(turned, "x") > span(turned, "y"), true);
  // East is up at bearing 90, so a camera point drawn below the middle puts the middle east of it.
  const shifted = coverTiles({ ...view, bearing: 90, shiftY: 3000 }, 14, 0);
  assert.equal(Math.min(...shifted.map((tile) => tile.x)) > Math.max(...turned.map((tile) => tile.x)), true);
});

test("a zoom around a point ends with that point where it was", async () => {
  const { zoomAroundCenter } = await load("tileCover.ts");
  const center = { lng: 17.0617, lat: 51.1079 };
  const around = { lng: 17.08, lat: 51.1 };
  const end = zoomAroundCenter(center, around, 14, 15);
  // One zoom in halves the distance from the pivot to the centre.
  assert.ok(Math.abs(end.lng - (around.lng + (center.lng - around.lng) / 2)) < 1e-9);
  assert.ok(end.lat > around.lat && end.lat < center.lat);
  const same = zoomAroundCenter(center, around, 14, 14);
  assert.ok(Math.abs(same.lng - center.lng) < 1e-9 && Math.abs(same.lat - center.lat) < 1e-9);
});

const TEMPLATE = "https://tiles.example/planet/v1/{z}/{x}/{y}.pbf";

const fakeMap = (camera = { lng: 17.0617, lat: 51.1079, zoom: 13.5 }) => {
  const handlers = {};
  const flights = [];
  const source = { tiles: [TEMPLATE], minzoom: 0, maxzoom: 14, tileSize: 512 };
  const map = {
    handlers,
    flights,
    on: (type, handler) => (handlers[type] = handler),
    once: (type, handler) => (handlers[`once:${type}`] = handler),
    getStyle: () => ({ sources: { openmaptiles: { type: "vector" }, shade: { type: "raster" } } }),
    getSource: (id) => (id === "openmaptiles" ? source : undefined),
    getContainer: () => ({ clientWidth: 393, clientHeight: 852 }),
    getCenter: () => ({ lng: camera.lng, lat: camera.lat }),
    getZoom: () => camera.zoom,
    getBearing: () => 0,
    getMinZoom: () => 0,
    getMaxZoom: () => 18,
    getPadding: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    isMoving: () => false,
    areTilesLoaded: () => true,
    flyTo(options) {
      flights.push(options);
      return this;
    },
    easeTo(options) {
      flights.push(options);
      return this;
    },
  };
  return map;
};

const fakeFetch = (bytes = 1000) => {
  const asked = [];
  const pending = [];
  globalThis.document = { visibilityState: "visible", addEventListener: () => undefined, removeEventListener: () => undefined };
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
  globalThis.fetch = (url, init) => {
    asked.push({ url, priority: init.priority });
    return new Promise((resolve) => pending.push(() => resolve({ arrayBuffer: async () => new ArrayBuffer(bytes) })));
  };
  const settle = async () => {
    while (pending.length) {
      pending.shift()();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  };
  return { asked, settle };
};

test("a flight loads the tiles at its end before the camera gets there", async () => {
  const { asked, settle } = fakeFetch();
  const { prefetchTiles } = await load("tilePrefetch.ts");
  const map = fakeMap();
  prefetchTiles(map);
  map.handlers["style.load"]();
  map.flyTo({ center: [17.03, 51.11], zoom: 16 });
  assert.equal(map.flights.length, 1);
  await settle();
  assert.equal(asked.length > 0, true);
  assert.equal(asked.every(({ url }) => url.startsWith("https://tiles.example/planet/v1/14/")), true);
  assert.equal(asked.every(({ priority }) => priority === "auto"), true);
});

test("a resting map loads the ring around it once, and stops at the data budget", async () => {
  const { asked, settle } = fakeFetch(2 * 1024 * 1024);
  const { prefetchTiles } = await load("tilePrefetch.ts");
  const map = fakeMap();
  prefetchTiles(map);
  map.handlers["style.load"]();
  map.handlers.idle();
  await settle();
  // 2 MB tiles and a 6 MB budget: three start at once, and each finished
  // tile lets one more start until the budget is used, so five in all.
  assert.equal(asked.length, 5);
  assert.equal(asked.every(({ priority }) => priority === "low"), true);
  map.handlers.idle();
  await settle();
  assert.equal(asked.length, 5);
});

test("the ring skips the tiles on screen and asks for each tile once", async () => {
  const { asked, settle } = fakeFetch();
  const { prefetchTiles } = await load("tilePrefetch.ts");
  const map = fakeMap();
  prefetchTiles(map);
  map.handlers["style.load"]();
  map.handlers.idle();
  await settle();
  const urls = asked.map(({ url }) => url);
  assert.equal(new Set(urls).size, urls.length);
  assert.equal(urls.includes("https://tiles.example/planet/v1/13/4484/2738.pbf"), false);
  assert.equal(urls.some((url) => url.includes("/12/")), true);
  assert.equal(urls.some((url) => url.includes("/14/")), true);
  const count = urls.length;
  map.handlers.idle();
  await settle();
  assert.equal(asked.length, count);
});

test("a tile is parsed for the map zoom, also past the source's last zoom", async () => {
  const { parseZoomFor } = await load("tileCover.ts");
  assert.equal(parseZoomFor(13.7, openFreeMap), 13);
  assert.equal(parseZoomFor(16.2, openFreeMap), 16);
});

test("the tiles of the cameras to expect load once the map rests", async () => {
  const { asked, settle } = fakeFetch();
  const { loadTilesAhead, prefetchTiles } = await load("tilePrefetch.ts");
  const { coverTiles } = await load("tileCover.ts");
  const map = fakeMap();
  let moving = true;
  map.isMoving = () => moving;
  map.areTilesLoaded = () => true;
  // Told before the style has its sources, as the card row does on its first frame.
  prefetchTiles(map);
  loadTilesAhead(map, [{ center: [17.03, 51.11], zoom: 16.2, offset: [0, -100] }]);
  map.handlers["style.load"]();
  await settle();
  assert.equal(asked.length, 0);
  moving = false;
  map.handlers.idle();
  await settle();
  const ahead = asked.filter(({ priority }) => priority === "auto").map(({ url }) => url);
  // The pin sits 100 px above the middle, so the view reaches further south.
  const landing = { lng: 17.03, lat: 51.11, zoom: 16.2, width: 393, height: 852, shiftY: -100 };
  assert.deepEqual(ahead, coverTiles(landing, 14, 0).map(({ x, y }) => `https://tiles.example/planet/v1/14/${x}/${y}.pbf`));
  assert.equal(ahead.length > 0, true);
  // The next rest asks for nothing twice.
  const count = asked.length;
  map.handlers.idle();
  await settle();
  assert.equal(asked.length, count);
});

const fakeTileManager = () => {
  class Id {
    constructor(overscaledZ, wrap, z, x, y) {
      Object.assign(this, { overscaledZ, wrap, z, x, y, key: `${overscaledZ}/${z}/${x}/${y}` });
    }
    overscaleFactor() {
      return 2 ** (this.overscaledZ - this.z);
    }
  }
  class Tile {
    constructor(tileID, size) {
      Object.assign(this, { tileID, size, state: "loading" });
    }
    hasData() {
      return this.state === "loaded";
    }
    getExpiryTimeout() {
      return 1000;
    }
  }
  const shown = new Tile(new Id(13, 0, 13, 4484, 2738), 512);
  shown.state = "loaded";
  const inView = new Map([[shown.tileID.key, shown]]);
  const cached = new Map();
  const unloaded = [];
  const source = {
    tileSize: 512,
    loadTile: async (tile) => {
      tile.state = source.fails ? "errored" : "loaded";
    },
    unloadTile: (tile) => unloaded.push(tile.tileID.key),
  };
  const manager = {
    getIds: () => [...inView.keys()],
    getTileByID: (key) => inView.get(key),
    getSource: () => source,
    _outOfViewCache: { has: (id) => cached.has(id.key), add: (id, tile, expiry) => cached.set(id.key, { tile, expiry }) },
  };
  return { map: { style: { tileManagers: { openmaptiles: manager } } }, inView, cached, unloaded, source, Tile, Id };
};

test("a tile loaded early waits in the map's memory at the size it is parsed for", async () => {
  const { loadTileEarly } = await load("tileMemory.ts");
  const { map, cached, unloaded } = fakeTileManager();
  await loadTileEarly(map, "openmaptiles", { z: 14, x: 8967, y: 5475 }, 16);
  const held = cached.get("16/14/8967/5475");
  assert.equal(held.tile.size, 2048);
  assert.equal(held.expiry, 1000);
  // Asked for again, it is not loaded twice.
  await loadTileEarly(map, "openmaptiles", { z: 14, x: 8967, y: 5475 }, 16);
  assert.equal(cached.size, 1);
  assert.deepEqual(unloaded, []);
});

test("a tile the map shows by then, or that failed, is let go", async () => {
  const { loadTileEarly } = await load("tileMemory.ts");
  const stand = fakeTileManager();
  const pending = loadTileEarly(stand.map, "openmaptiles", { z: 14, x: 8967, y: 5475 }, 16);
  stand.inView.set("16/14/8967/5475", new stand.Tile(new stand.Id(16, 0, 14, 8967, 5475), 2048));
  await pending;
  stand.source.fails = true;
  await loadTileEarly(stand.map, "openmaptiles", { z: 14, x: 8968, y: 5475 }, 16);
  assert.equal(stand.cached.size, 0);
  assert.deepEqual(stand.unloaded, ["16/14/8967/5475", "16/14/8968/5475"]);
});

test("a map without the parts to load a tile early says so", async () => {
  const { loadTileEarly } = await load("tileMemory.ts");
  assert.equal(loadTileEarly({}, "openmaptiles", { z: 14, x: 8967, y: 5475 }, 16), null);
  const { map, inView } = fakeTileManager();
  assert.equal(loadTileEarly(map, "other", { z: 14, x: 8967, y: 5475 }, 16), null);
  // With no tile on screen there is nothing to build one from.
  inView.clear();
  assert.equal(loadTileEarly(map, "openmaptiles", { z: 14, x: 8967, y: 5475 }, 16), null);
});

test("a flight puts the tiles at its end into the map's memory when it can", async () => {
  const { asked, settle } = fakeFetch();
  const { prefetchTiles } = await load("tilePrefetch.ts");
  const { coverTiles } = await load("tileCover.ts");
  const map = fakeMap();
  const stand = fakeTileManager();
  map.style = stand.map.style;
  prefetchTiles(map);
  map.handlers["style.load"]();
  map.flyTo({ center: [17.03, 51.11], zoom: 16.2 });
  // Three load at a time, the rest as those finish.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await settle();
  const landing = { lng: 17.03, lat: 51.11, zoom: 16.2, width: 393, height: 852 };
  assert.deepEqual([...stand.cached.keys()], coverTiles(landing, 14, 0).map(({ x, y }) => `16/14/${x}/${y}`));
  assert.equal(stand.cached.size > 0, true);
  assert.equal(asked.length, 0);
});

test("a tile still loading when the style is replaced ends there", async () => {
  const { loadTileEarly, stopEarlyLoadsOfOldStyle } = await load("tileMemory.ts");
  const stand = fakeTileManager();
  const aborted = [];
  // The old style's worker never answers.
  stand.source.loadTile = (tile) => {
    tile.abortController = { abort: () => aborted.push(tile.tileID.key) };
    return new Promise(() => undefined);
  };
  const pending = loadTileEarly(stand.map, "openmaptiles", { z: 14, x: 8967, y: 5475 }, 16);
  stopEarlyLoadsOfOldStyle(stand.map);
  let ended = false;
  void pending.then(() => (ended = true));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(ended, false);
  stand.map.style = { tileManagers: {} };
  stopEarlyLoadsOfOldStyle(stand.map);
  await pending;
  assert.deepEqual(aborted, ["16/14/8967/5475"]);
  assert.equal(stand.cached.size, 0);
});

test("a tile that fails to load early is let go and the load still ends", async () => {
  const { loadTileEarly } = await load("tileMemory.ts");
  const stand = fakeTileManager();
  stand.source.loadTile = async () => {
    throw new Error("offline");
  };
  await loadTileEarly(stand.map, "openmaptiles", { z: 14, x: 8967, y: 5475 }, 16);
  assert.deepEqual(stand.unloaded, ["16/14/8967/5475"]);
});

test("the ring waits while the map moves", async () => {
  const { asked, settle } = fakeFetch();
  const { prefetchTiles } = await load("tilePrefetch.ts");
  const map = fakeMap();
  let moving = true;
  map.isMoving = () => moving;
  prefetchTiles(map);
  map.handlers["style.load"]();
  map.handlers.idle();
  await settle();
  assert.equal(asked.length, 0);
  moving = false;
  map.handlers.idle();
  await settle();
  assert.equal(asked.length > 0, true);
});
