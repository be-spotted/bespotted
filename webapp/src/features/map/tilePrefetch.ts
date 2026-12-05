import type { EaseToOptions, LngLatLike, Map as MaplibreMap, PaddingOptions, PointLike, VectorTileSource } from "maplibre-gl";

import { coverTiles, parseZoomFor, tileUrl, tileZoomFor, zoomAroundCenter, type CoverView, type TileCoord } from "./tileCover";
import { loadTileEarly, stopEarlyLoadsOfOldStyle } from "./tileMemory";

// maplibre asks for a tile only once it is on screen, so every pan, zoom and
// camera flight waits for the network and then for the parse. This loads the
// tiles the user is about to see:
// - before a flight, the tiles at its end, into the map's memory;
// - when the map rests, the tiles of the camera ends it was told to expect
//   (the posts next to the card in view), into the map's memory;
// - when the map rests, a ring around the view, the zoom above and the zoom
//   below, into the browser's HTTP cache (OpenFreeMap tiles are cached for
//   years), where maplibre finds them without the network.
const PARALLEL = 3;
// A zoom 14 tile in a city centre weighs up to ~300 kB, so the tiles loaded
// while the map rests have a budget. Flight ends have none: maplibre loads
// those tiles a moment later anyway.
const RESTING_BUDGET_BYTES = 6 * 1024 * 1024;
const RING = 0.5;

// A tile in the HTTP cache is asked for once. A tile in the map's memory can
// be dropped again, so it may be loaded again.
type Job = { key: string; once: boolean; resting: boolean; load: () => Promise<number> };
export type TileCamera = Pick<EaseToOptions, "center" | "zoom" | "offset" | "padding" | "around" | "bearing">;

const download = (url: string, resting: boolean) =>
  fetch(url, { credentials: "same-origin", priority: resting ? "low" : "auto" })
    .then((response) => response.arrayBuffer())
    .then((body) => body.byteLength);

const ahead = new WeakMap<MaplibreMap, (cameras: TileCamera[]) => void>();

/**
 * Tells the map where its camera is likely to go next, so the tiles there are
 * ready when it does. Each call replaces the cameras of the one before.
 */
export const loadTilesAhead = (map: MaplibreMap, cameras: TileCamera[]) => ahead.get(map)?.(cameras);

const worthPrefetching = () => {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !connection?.saveData && !/2g/.test(connection?.effectiveType ?? "");
};

const lngLatOf = (center: LngLatLike) => {
  if (Array.isArray(center)) return { lng: center[0], lat: center[1] };
  return { lng: "lng" in center ? center.lng : center.lon, lat: center.lat };
};

const pointOf = (point: PointLike | undefined) =>
  !point ? { x: 0, y: 0 } : Array.isArray(point) ? { x: point[0], y: point[1] } : { x: point.x, y: point.y };

const paddingShift = (padding: Partial<PaddingOptions>) => ({
  x: ((padding.left ?? 0) - (padding.right ?? 0)) / 2,
  y: ((padding.top ?? 0) - (padding.bottom ?? 0)) / 2,
});

export function prefetchTiles(map: MaplibreMap) {
  const started = new Set<string>();
  let flight: Job[] = [];
  // The cameras are kept, not only their jobs: they can come before the
  // style has its sources, and a tile loaded early can be dropped again.
  let expectedCameras: TileCamera[] = [];
  let expected: Job[] = [];
  let rest: Job[] = [];
  let running = 0;
  let restingBytes = 0;
  let removed = false;
  let vectorIds: string[] = [];
  map.on("style.load", () => {
    stopEarlyLoadsOfOldStyle(map);
    vectorIds = Object.entries(map.getStyle()?.sources ?? {})
      .filter(([, source]) => source.type === "vector")
      .map(([id]) => id);
  });

  // Tiles for a later move must not hold up the ones the map is showing now.
  const calm = () => {
    try {
      return !map.isMoving() && map.areTilesLoaded();
    } catch {
      return false;
    }
  };

  const pump = () => {
    // Save-Data can be turned on while the map is open.
    while (!removed && running < PARALLEL && document.visibilityState !== "hidden" && worthPrefetching()) {
      const job = flight.shift() ?? (calm() ? expected.shift() ?? (restingBytes < RESTING_BUDGET_BYTES ? rest.shift() : undefined) : undefined);
      if (!job) return;
      if (started.has(job.key)) continue;
      started.add(job.key);
      running += 1;
      job
        .load()
        .then((bytes) => {
          if (job.resting) restingBytes += bytes;
        })
        .catch(() => undefined)
        .finally(() => {
          if (!job.once) started.delete(job.key);
          running -= 1;
          pump();
        });
    }
  };

  const sources = () =>
    vectorIds.flatMap((id) => {
      const source = map.getSource<VectorTileSource>(id);
      return source?.tiles?.length ? [{ id, source, templates: source.tiles }] : [];
    });

  const viewOf = (camera: TileCamera): CoverView => {
    const container = map.getContainer();
    const zoom = Math.min(Math.max(camera.zoom ?? map.getZoom(), map.getMinZoom()), map.getMaxZoom());
    const center = camera.around
      ? zoomAroundCenter(map.getCenter(), lngLatOf(camera.around), map.getZoom(), zoom)
      : camera.center
        ? lngLatOf(camera.center)
        : map.getCenter();
    const padding =
      typeof camera.padding === "object" ? { ...map.getPadding(), ...camera.padding } : typeof camera.padding === "number" ? {} : map.getPadding();
    const shift = paddingShift(padding);
    const offset = pointOf(camera.offset);
    return {
      lng: center.lng,
      lat: center.lat,
      zoom,
      width: container.clientWidth,
      height: container.clientHeight,
      shiftX: shift.x + offset.x,
      shiftY: shift.y + offset.y,
      bearing: camera.bearing ?? map.getBearing(),
    };
  };

  // Tiles maplibre already shows are loaded; asking for them again is wasted work.
  const onScreen = (templates: string[], source: VectorTileSource) => {
    const zoom = tileZoomFor(map.getZoom(), source);
    const shown = zoom === null ? [] : coverTiles(viewOf({}), zoom, 0);
    return new Set(shown.map((tile) => tileUrl(templates, tile, source.scheme)));
  };

  const jobsFor = (view: CoverView, levels: { delta: number; margin: number }[], resting: boolean): Job[] =>
    sources().flatMap(({ source, templates }) => {
      const base = tileZoomFor(view.zoom, source);
      if (base === null) return [];
      const shown = onScreen(templates, source);
      const seen = new Set<number>();
      return levels.flatMap(({ delta, margin }) => {
        const zoom = Math.min(base + delta, source.maxzoom);
        if (zoom < source.minzoom || seen.has(zoom)) return [];
        seen.add(zoom);
        return coverTiles(view, zoom, margin).flatMap((tile: TileCoord) => {
          const url = tileUrl(templates, tile, source.scheme);
          return url && !shown.has(url) ? [{ key: url, once: true, resting, load: () => download(url, resting) }] : [];
        });
      });
    });

  // The tiles a camera shows, loaded into the map's memory. A map that
  // cannot take a tile early gets it into the HTTP cache.
  const landingJobs = (camera: TileCamera): Job[] => {
    const view = viewOf(camera);
    return sources().flatMap(({ id, source, templates }) => {
      const zoom = tileZoomFor(view.zoom, source);
      if (zoom === null) return [];
      const parseZoom = parseZoomFor(view.zoom, source);
      return coverTiles(view, zoom, 0).flatMap((tile: TileCoord) => {
        const url = tileUrl(templates, tile, source.scheme);
        if (!url) return [];
        const cacheOnce = () => {
          if (started.has(url)) return Promise.resolve(0);
          started.add(url);
          return download(url, false).catch((error: unknown) => {
            started.delete(url);
            throw error;
          });
        };
        const load = () => loadTileEarly(map, id, tile, parseZoom)?.then(() => 0) ?? cacheOnce();
        return [{ key: `${id}/${parseZoom}/${tile.z}/${tile.x}/${tile.y}`, once: false, resting: false, load }];
      });
    });
  };

  const beforeFlight = (camera: TileCamera) => {
    if (removed || !worthPrefetching()) return;
    flight = landingJobs(camera);
    pump();
  };

  const expect = () => {
    if (removed || !worthPrefetching()) return;
    expected = expectedCameras.flatMap(landingJobs);
    pump();
  };
  ahead.set(map, (cameras) => {
    expectedCameras = cameras;
    expect();
  });

  for (const name of ["flyTo", "easeTo"] as const) {
    const original = map[name].bind(map) as (options: TileCamera, eventData?: unknown) => MaplibreMap;
    // The app's camera moves and maplibre's double tap, double click, keys and
    // fling call these two. zoomIn, zoomOut and fitBounds go past them.
    map[name] = ((options: TileCamera, eventData?: unknown) => {
      beforeFlight(options ?? {});
      return original(options, eventData);
    }) as never;
  }

  map.on("idle", () => {
    if (removed || !worthPrefetching()) return;
    if (restingBytes < RESTING_BUDGET_BYTES) {
      const view = viewOf({});
      const ring = Math.max(view.width, view.height) * RING;
      rest = jobsFor(view, [{ delta: 0, margin: ring }, { delta: -1, margin: ring }, { delta: 1, margin: 0 }], true);
    }
    expect();
  });
  document.addEventListener("visibilitychange", pump);
  map.once("remove", () => {
    removed = true;
    document.removeEventListener("visibilitychange", pump);
  });
}
