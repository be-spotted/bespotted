import { useEffect, useRef, useState } from "react";
import type * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { AppLanguage } from "@shared/app/types";
import { PLACE_HUB_POI_FILTER } from "@shared/features/map/placeHubPoi";
import { PLACE_HUB_MIN_ZOOM, type HubPlace } from "@shared/features/map/placeHubs";
import {
  PLACE_SOURCE,
  PLACE_SOURCE_LAYER,
  placeInArea,
  tilePlacesOf,
  viewTilesOf,
  type TileArea,
} from "@shared/features/map/tilePlaces";

export type TilePlaces = {
  // Every meeting place read from the tiles at hub zooms in this language, so
  // the hubs stay when tiles leave the cache or the style reloads.
  known: HubPlace[];
  // The places in the tiles of the view and the area those tiles cover (null
  // when they are missing or still loading), for search and the composer.
  loaded: HubPlace[];
  area: TileArea | null;
};

const EMPTY: TilePlaces = { known: [], loaded: [], area: null };

// Meeting places from the vector tiles already loaded for the map.
const loadedPlaces = (map: MaplibreMap, language: AppLanguage): HubPlace[] => {
  if (!map.getSource(PLACE_SOURCE)) return [];
  return tilePlacesOf(
    map.querySourceFeatures(PLACE_SOURCE, {
      sourceLayer: PLACE_SOURCE_LAYER,
      filter: PLACE_HUB_POI_FILTER as maplibregl.FilterSpecification,
    }),
    language,
  );
};

const viewTiles = (map: MaplibreMap) => {
  const bounds = map.getBounds();
  return viewTilesOf({ west: bounds.getWest(), south: bounds.getSouth(), east: bounds.getEast(), north: bounds.getNorth() });
};

// Reads the meeting places of the map tiles. Tiles hold every place only from
// zoom 14, so places are read there and kept. Reading them is slow, so it runs
// only when a tile not read before is in view; a move inside tiles already
// read changes nothing and renders nothing.
export function useTilePlaces(map: MaplibreMap | null, enabled: boolean, language: AppLanguage) {
  const [places, setPlaces] = useState<TilePlaces>(EMPTY);
  const refreshRef = useRef<() => void>(() => undefined);
  const latest = useRef({ enabled, language });
  latest.current = { enabled, language };

  useEffect(() => {
    if (!map) return;
    let known = new Map<string, HubPlace>();
    let read = new Set<string>();
    let knownLanguage = latest.current.language;
    let key = "";

    const refresh = () => {
      const { enabled: on, language: lang } = latest.current;
      let changed = false;
      if (lang !== knownLanguage) {
        known = new Map();
        read = new Set();
        knownLanguage = lang;
        changed = true;
      }
      const view = on && map.getZoom() >= PLACE_HUB_MIN_ZOOM && map.getSource(PLACE_SOURCE) ? viewTiles(map) : null;
      if (view && view.keys.some((tile) => !read.has(tile)) && map.isSourceLoaded(PLACE_SOURCE)) {
        for (const place of loadedPlaces(map, lang)) {
          if (known.has(place.id)) continue;
          known.set(place.id, place);
          changed = true;
        }
        for (const tile of view.keys) read.add(tile);
      }
      const area = view && view.keys.every((tile) => read.has(tile)) ? view.area : null;
      const nextKey = `${knownLanguage}|${known.size}|${area?.join(",")}`;
      if (nextKey === key) return;
      key = nextKey;
      const knownList = changed ? [...known.values()] : null;
      setPlaces((current) => {
        const all = knownList ?? current.known;
        return { known: all, loaded: area ? all.filter((place) => placeInArea(place, area)) : [], area };
      });
    };
    refreshRef.current = refresh;

    let frame = 0;
    const scheduleRefresh = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    };
    const onSourceData = (event: maplibregl.MapSourceDataEvent) => {
      if (event.isSourceLoaded && event.sourceId === PLACE_SOURCE) scheduleRefresh();
    };
    map.on("moveend", scheduleRefresh);
    map.on("idle", scheduleRefresh);
    map.on("sourcedata", onSourceData);
    return () => {
      cancelAnimationFrame(frame);
      map.off("moveend", scheduleRefresh);
      map.off("idle", scheduleRefresh);
      map.off("sourcedata", onSourceData);
      refreshRef.current = () => undefined;
    };
  }, [map]);

  useEffect(() => {
    refreshRef.current();
  }, [enabled, language]);

  return places;
}
