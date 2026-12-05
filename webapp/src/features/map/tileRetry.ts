import type { Map as MaplibreMap } from "maplibre-gl";

// maplibre never asks again for a tile whose request failed, so one dropped
// request leaves a hole in the map until the user moves far away, and a tile
// server that was down for a minute leaves the whole map black. Ask again a
// few times, then calmly while the tiles still fail: every half minute while
// the page is shown, when it is shown again, after the map rests and when the
// connection comes back. A tile that loads is forgotten.
const RETRY_DELAYS_MS = [400, 1500, 5000, 15000];
const FORGET_AFTER_MS = 60_000;
const SWEEP_MS = 30_000;

type TileRef = { sourceId: string; x: number; y: number; z: number };
type TileEvent = {
  sourceId?: string;
  tile?: { tileID?: { canonical?: { x: number; y: number; z: number } } };
};

const tileKey = (event: unknown) => {
  const { sourceId, tile } = event as TileEvent;
  const id = tile?.tileID?.canonical;
  if (!sourceId || !id) return null;
  return { key: `${sourceId}/${id.z}/${id.x}/${id.y}`, ref: { sourceId, x: id.x, y: id.y, z: id.z } };
};

export function retryFailedTiles(map: MaplibreMap) {
  const failed = new Map<string, { ref: TileRef; attempts: number; at: number }>();
  const timers = new Set<number>();

  const refresh = ({ sourceId, x, y, z }: TileRef) => {
    if (map.getSource(sourceId)) map.refreshTiles(sourceId, [{ x, y, z }]);
  };

  const onError = (event: unknown) => {
    const tile = tileKey(event);
    if (!tile) return;
    const { key, ref } = tile;
    const now = Date.now();
    if (failed.size > 500) {
      for (const [stale, entry] of failed) if (now - entry.at >= FORGET_AFTER_MS) failed.delete(stale);
    }
    const known = failed.get(key);
    const attempts = known && now - known.at < FORGET_AFTER_MS ? known.attempts : 0;
    failed.set(key, { ref, attempts: attempts + 1, at: now });
    const delay = RETRY_DELAYS_MS[attempts];
    if (delay === undefined) return;
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      refresh(ref);
    }, delay);
    timers.add(timer);
  };

  const onData = (event: unknown) => {
    const tile = tileKey(event);
    if (tile) failed.delete(tile.key);
  };

  const retryAll = () => {
    if (!failed.size || document.visibilityState === "hidden") return;
    for (const entry of failed.values()) refresh(entry.ref);
  };

  const onOnline = () => {
    const refs = [...failed.values()].map((entry) => entry.ref);
    failed.clear();
    refs.forEach(refresh);
  };

  const onVisible = () => {
    if (document.visibilityState === "visible") retryAll();
  };

  const sweep = window.setInterval(retryAll, SWEEP_MS);
  map.on("error", onError);
  map.on("data", onData);
  map.on("moveend", retryAll);
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisible);
  map.once("remove", () => {
    window.clearInterval(sweep);
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisible);
    for (const timer of timers) window.clearTimeout(timer);
  });
}
