import type { Map as MaplibreMap, OverscaledTileID } from "maplibre-gl";

// A tile of the source's last zoom holds every building and place: in a city
// centre one weighs 200-330 kB, so on a slow phone link the map stays empty
// for seconds where it lands. maplibre draws a coarser tile in the meantime
// only once it holds one, and it asks for one only after a tile failed. This
// asks for the tile two zooms up as well (about 80 kB for the area of 16), so
// water, parks and main roads show first. maplibre clips it under the tiles
// that have loaded and drops it once they all have. It reaches into the tile
// manager the way tileMemory.ts does (checked against 6.16); where a part is
// missing the map keeps maplibre's own behaviour.
const COARSER_BY = 2;

type TileManager = MaplibreMap["style"]["tileManagers"][string];
type Retained = Record<string, OverscaledTileID>;

const patched = new WeakSet<TileManager>();

const hasLoadedAncestor = (manager: TileManager, retained: Retained, id: OverscaledTileID, coarse: OverscaledTileID) => {
  for (let z = id.overscaledZ - 1; z > coarse.overscaledZ; z -= 1) {
    const key = id.scaledTo(z).key;
    if (retained[key] && manager.getTileByID(key)?.hasData()) return true;
  }
  return false;
};

function showCoarseWhileLoading(manager: TileManager) {
  if (patched.has(manager)) return;
  patched.add(manager);
  const source = manager.getSource();
  if (source.type !== "vector" || typeof manager._updateRetainedTiles !== "function" || typeof manager._addTile !== "function") return;
  const retain = manager._updateRetainedTiles.bind(manager);
  manager._updateRetainedTiles = (ideal, zoom) => {
    const retained = retain(ideal, zoom);
    try {
      for (const id of ideal) {
        const coarseZ = id.canonical.z - COARSER_BY;
        if (id.canonical.z < source.maxzoom || coarseZ < source.minzoom) continue;
        if (manager.getTileByID(id.key)?.hasData()) continue;
        const coarse = id.scaledTo(coarseZ);
        if (retained[coarse.key] || hasLoadedAncestor(manager, retained, id, coarse)) continue;
        manager._addTile(coarse);
        retained[coarse.key] = coarse;
      }
    } catch {
      // A maplibre that changed inside: keep what it retained itself.
    }
    return retained;
  };
}

export function showCoarseTilesWhileLoading(map: MaplibreMap) {
  map.on("style.load", () => {
    for (const manager of Object.values(map.style?.tileManagers ?? {})) showCoarseWhileLoading(manager);
  });
}
