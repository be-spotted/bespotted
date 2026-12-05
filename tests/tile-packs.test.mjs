import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);
const { homeBounds, planTilePacks, tileJsonUrl, tilesAddress } = await import("../src/features/map/tiles/tilePacks.ts");

const STYLE = "https://tiles.example/styles/liberty";
const TILES = "https://tiles.example/planet/20261122/{z}/{x}/{y}.pbf";
const WROCLAW = [17.0617, 51.1079];
const none = new Set();
const plan = (packs, extra = {}) => planTilePacks({ packs, unfinished: none, home: WROCLAW, styleUrl: STYLE, tiles: TILES, ...extra });
const pack = (id, order, metadata = {}) => ({ id, bounds: order.bounds, metadata: { ...order.metadata, ...metadata } });

test("a first run orders the home area and Poland", () => {
  const { create, remove, resume } = plan([]);
  assert.deepEqual([remove, resume], [[], []]);
  assert.equal(create.length, 2);
  const [home, country] = create;
  assert.deepEqual([home.minZoom, home.maxZoom, country.minZoom, country.maxZoom], [10, 14, 5, 6]);
  assert.deepEqual(home.bounds, homeBounds(WROCLAW));
  const [west, south, east, north] = home.bounds;
  assert.ok(Math.abs((north - south) * 111.32 - 9) < 0.01);
  assert.ok(Math.abs((east - west) * 111.32 * Math.cos((51.1079 * Math.PI) / 180) - 9) < 0.01);
  assert.equal(home.mapStyle, STYLE);
});

test("packs that are current are left alone", () => {
  const first = plan([]).create;
  const kept = first.map((order, index) => pack(`p${index}`, order));
  assert.deepEqual(plan(kept), { remove: [], create: [], resume: [] });
  // A walk of 2 km stays inside the home area.
  assert.deepEqual(plan(kept, { home: [17.0617, 51.1259] }), { remove: [], create: [], resume: [] });
});

test("an unfinished download goes on", () => {
  const kept = plan([]).create.map((order, index) => pack(`p${index}`, order));
  assert.deepEqual(plan(kept, { unfinished: new Set(["p0"]) }).resume, ["p0"]);
});

test("the home pack follows the person, the country pack stays", () => {
  const kept = plan([]).create.map((order, index) => pack(`p${index}`, order));
  const moved = plan(kept, { home: [19.94, 50.06] });
  assert.deepEqual(moved.remove, ["p0"]);
  assert.equal(moved.create.length, 1);
  assert.deepEqual(moved.create[0].bounds, homeBounds([19.94, 50.06]));
});

test("new weekly tiles or another map style replace both packs", () => {
  const kept = plan([]).create.map((order, index) => pack(`p${index}`, order));
  for (const extra of [{ tiles: TILES.replace("20261122", "20261129") }, { styleUrl: "https://tiles.example/styles/dark" }]) {
    const next = plan(kept, extra);
    assert.deepEqual(next.remove, ["p0", "p1"]);
    assert.equal(next.create.length, 2);
  }
});

test("packs of other code are never touched, doubles are removed", () => {
  const [home] = plan([]).create;
  const next = plan([pack("a", home), pack("b", home), { id: "x", bounds: home.bounds, metadata: {} }]);
  assert.deepEqual(next.remove, ["b"]);
});

test("the tiles' address comes from the TileJSON or the style itself", () => {
  const byUrl = { sources: { ne: { type: "raster", tiles: ["r"] }, openmaptiles: { type: "vector", url: "https://tiles.example/planet" } } };
  assert.equal(tileJsonUrl(byUrl), "https://tiles.example/planet");
  assert.equal(tilesAddress(byUrl, { tiles: [TILES] }), TILES);
  assert.equal(tilesAddress(byUrl, null), null);
  const inline = { sources: { openmaptiles: { type: "vector", tiles: [TILES] } } };
  assert.equal(tileJsonUrl(inline), null);
  assert.equal(tilesAddress(inline, null), TILES);
  assert.equal(tilesAddress("https://tiles.example/styles/liberty", null), null);
});
