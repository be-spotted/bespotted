import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { showCoarseTilesWhileLoading } = await import(new URL("../webapp/src/features/map/coarseTiles.ts", import.meta.url).href);

// The parts of maplibre's OverscaledTileID the code reads.
class TileId {
  constructor(overscaledZ, z, x, y) {
    this.overscaledZ = overscaledZ;
    this.canonical = { z, x, y };
    this.key = `${overscaledZ}/${z}/${x}/${y}`;
  }
  scaledTo(target) {
    if (target > this.canonical.z) return new TileId(target, this.canonical.z, this.canonical.x, this.canonical.y);
    const shift = this.canonical.z - target;
    return new TileId(target, target, this.canonical.x >> shift, this.canonical.y >> shift);
  }
}

// A tile manager whose maplibre part retains the ideal tiles plus `alsoRetained`.
function setup({ type = "vector", loaded = [], alsoRetained = [] } = {}) {
  const tiles = new Map(loaded.map((key) => [key, { hasData: () => true }]));
  const added = [];
  const manager = {
    getSource: () => ({ type, minzoom: 0, maxzoom: 14 }),
    getTileByID: (key) => tiles.get(key),
    _addTile: (id) => {
      added.push(id.key);
      if (!tiles.has(id.key)) tiles.set(id.key, { hasData: () => false });
      return tiles.get(id.key);
    },
    _updateRetainedTiles: (ideal) => Object.fromEntries([...ideal, ...alsoRetained].map((id) => [id.key, id])),
  };
  const handlers = {};
  showCoarseTilesWhileLoading({ on: (name, handler) => (handlers[name] = handler), style: { tileManagers: { openmaptiles: manager } } });
  handlers["style.load"]();
  // A second style load must not wrap the same manager twice.
  handlers["style.load"]();
  return { retain: (ideal) => manager._updateRetainedTiles(ideal, 15), added };
}

const Z14 = [new TileId(15, 14, 8968, 5477), new TileId(15, 14, 8969, 5477)];

test("loading tiles of the last zoom keep the tile two zooms up while they load", () => {
  const { retain, added } = setup();
  const retained = retain(Z14);
  assert.deepEqual(added, ["12/12/2242/1369"], "one coarse tile serves both, added once");
  assert.ok(retained["12/12/2242/1369"]);
  assert.ok(retained[Z14[0].key] && retained[Z14[1].key], "the tiles maplibre wanted stay");
});

test("no coarse tile once the tiles are in", () => {
  const { retain, added } = setup({ loaded: Z14.map((id) => id.key) });
  retain(Z14);
  assert.deepEqual(added, []);
});

test("no coarse tile before the last zoom, whose tiles are light", () => {
  const { retain, added } = setup();
  retain([new TileId(13, 13, 4484, 2738)]);
  assert.deepEqual(added, []);
});

test("no coarse tile under a loaded parent maplibre already kept", () => {
  const parent = new TileId(13, 13, 4484, 2738);
  const { retain, added } = setup({ loaded: [parent.key], alsoRetained: [parent] });
  retain(Z14);
  assert.deepEqual(added, []);
});

test("only vector sources", () => {
  const { retain, added } = setup({ type: "raster" });
  retain(Z14);
  assert.deepEqual(added, []);
});
