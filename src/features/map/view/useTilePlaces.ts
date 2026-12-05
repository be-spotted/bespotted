import type { MapRef } from "@maplibre/maplibre-react-native";
import { useEffect, useRef, useState, type RefObject } from "react";

import type { AppLanguage } from "../../../app/types";
import { PLACE_HUB_MIN_ZOOM, type HubPlace } from "../placeHubs";
import { placeInArea, tilePlacesOf, viewTilesOf } from "../tilePlaces";
import type { LoadedPlaces } from "../useDraftHubPlace";
import { mapView } from "./mapViewStore";
import { TILE_PLACE_PROBE } from "./TilePlaceProbe";

// Tiles that just came into view need a moment to be drawn before the probe
// layer can be read.
const READ_DELAY_MS = 500;
const NO_PLACES: HubPlace[] = [];

export type TilePlaces = { known: HubPlace[]; loaded: LoadedPlaces };
const EMPTY: TilePlaces = { known: NO_PLACES, loaded: { places: NO_PLACES, area: null } };

const sameArea = (left: LoadedPlaces["area"], right: LoadedPlaces["area"]) =>
  !!left && !!right && left.every((value, index) => value === right[index]);

// The base map's meeting places (cafes, parks), read from the invisible probe
// layer once the map rests at a hubs zoom, never on a camera frame. Places are
// kept, so the hubs stay when tiles leave the cache; only a new place renders.
export function useTilePlaces(map: RefObject<MapRef | null>, enabled: boolean, language: AppLanguage) {
  const [places, setPlaces] = useState<TilePlaces>(EMPTY);
  const latest = useRef({ enabled, language });
  latest.current = { enabled, language };
  useEffect(() => {
    let known = new Map<string, HubPlace>();
    let knownLanguage = latest.current.language;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ticket = 0;
    const read = async () => {
      const rest = mapView.getRest();
      const { enabled: on, language: lang } = latest.current;
      if (!on || !rest || rest.zoom < PLACE_HUB_MIN_ZOOM || !map.current) return;
      const run = ++ticket;
      let features: GeoJSON.Feature[];
      try {
        features = await map.current.queryRenderedFeatures({ layers: [TILE_PLACE_PROBE] });
      } catch {
        return;
      }
      if (run !== ticket || mapView.isMoving()) return;
      let changed = lang !== knownLanguage;
      if (changed) {
        known = new Map();
        knownLanguage = lang;
      }
      for (const place of tilePlacesOf(features, lang)) {
        if (known.has(place.id)) continue;
        known.set(place.id, place);
        changed = true;
      }
      const [west, south, east, north] = rest.bounds;
      const { area } = viewTilesOf({ west, south, east, north });
      const all = changed ? [...known.values()] : null;
      // The same places over the same tiles keep the state, so a pan that
      // ends without new places renders nothing.
      setPlaces((current) => {
        const list = all ?? current.known;
        if (!all && sameArea(current.loaded.area, area)) return current;
        return { known: list, loaded: { places: list.filter((place) => placeInArea(place, area)), area } };
      });
    };
    const unsubscribe = mapView.subscribeRest(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void read(), READ_DELAY_MS);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [map]);
  return places;
}
