import type { Map as MaplibreMap } from "maplibre-gl";

import type { TileCoord } from "./tileCover";

// maplibre fetches and parses a tile only once it is on screen, and on
// Chrome one worker parses them all in turn. So a tile that is already in the
// HTTP cache still leaves a hole where the camera lands, for as long as the
// parse takes. maplibre has no call to load a tile early. This builds the
// tile the way its tile manager does and puts it in the manager's cache of
// tiles out of view, where the manager looks first when the tile comes on
// screen. It reaches into maplibre's own parts (typed in its .d.ts, checked
// against 6.16): where one is missing it returns null and the caller keeps
// to the HTTP cache.
type TileManager = MaplibreMap["style"]["tileManagers"][string];
type Tile = NonNullable<ReturnType<TileManager["getTileByID"]>>;
type TileId = Tile["tileID"];

type EarlyLoad = { sourceId: string; manager: TileManager; stop: () => void };

const loading = new WeakMap<MaplibreMap, Set<EarlyLoad>>();

const managerOf = (map: MaplibreMap, sourceId: string): TileManager | null => {
  const manager = map.style?.tileManagers?.[sourceId];
  return manager && typeof manager._outOfViewCache?.add === "function" && typeof manager.getIds === "function" ? manager : null;
};

/**
 * Loads one tile into the map's memory before it is on screen. `overscaledZ`
 * is the zoom the tile is parsed for: past the source's last zoom maplibre
 * parses the same file again for every whole zoom. Resolves once the tile is
 * ready (or already was); null when this map cannot take tiles early.
 */
export function loadTileEarly(map: MaplibreMap, sourceId: string, { z, x, y }: TileCoord, overscaledZ: number): Promise<void> | null {
  try {
    const manager = managerOf(map, sourceId);
    // Neither class is exported, so they come from a tile the map holds.
    const shown = manager?.getTileByID(manager.getIds()[0]);
    if (!manager || !shown) return null;
    const TileClass = shown.constructor as new (id: TileId, size: number) => Tile;
    const IdClass = shown.tileID.constructor as new (overscaledZ: number, wrap: number, z: number, x: number, y: number) => TileId;
    const source = manager.getSource();
    const cache = manager._outOfViewCache;
    const id = new IdClass(overscaledZ, 0, z, x, y);
    const held = () => !!manager.getTileByID(id.key) || cache.has(id);
    if (held()) return Promise.resolve();
    const tile = new TileClass(id, source.tileSize * id.overscaleFactor());
    const loads = loading.get(map) ?? new Set<EarlyLoad>();
    loading.set(map, loads);
    return new Promise<void>((resolve) => {
      const load: EarlyLoad = {
        sourceId,
        manager,
        stop: () => {
          loads.delete(load);
          tile.aborted = true;
          tile.abortController?.abort();
          resolve();
        },
      };
      loads.add(load);
      const settle = (keep: boolean) => {
        if (!loads.delete(load)) return;
        // The map may have loaded the tile itself in the meantime.
        if (keep && tile.hasData() && !held()) cache.add(id, tile, tile.getExpiryTimeout());
        else void source.unloadTile?.(tile);
        resolve();
      };
      Promise.resolve(source.loadTile(tile)).then(
        () => settle(true),
        () => settle(false),
      );
    });
  } catch {
    return null;
  }
}

/**
 * A style that is replaced takes its workers' answers with it, so a tile
 * still loading for it would never finish. Ends those loads.
 */
export function stopEarlyLoadsOfOldStyle(map: MaplibreMap) {
  for (const load of [...(loading.get(map) ?? [])]) if (managerOf(map, load.sourceId) !== load.manager) load.stop();
}
