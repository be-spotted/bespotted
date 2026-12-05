import { useEffect, useMemo, useRef } from "react";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import type { BespottedApi } from "../../../lib/api/client";
import { cityMinZoom } from "../cityZoom";
import { countryCamera } from "../countryCamera";
import { countryView } from "../countryView";
import type { CountryCities } from "../countryLayout";
import type { MapCityTarget } from "../feed/useMapCities";
import { levelStartZoom, type LevelScale } from "../mapLevels";
import type { HubPlace } from "../placeHubs";
import { usePlaceHubOverrides } from "../usePlaceHubOverrides";
import type { ViewSize } from "../groupCamera";
import { mapView, type MapRest } from "./mapViewStore";
import { useFarLevels, useLevelLayouts, useLevelSource } from "./useLevelLayouts";
import { useMapLevel } from "./useMapLevel";

const NO_SCALE: LevelScale = { minZoom: 0, cityZoom: 0 };
// Zooming in this close to the areas level fetches the posts of the city in
// the middle of the view, so they are in before its square splits.
const APPROACH_ZOOMS = 1.5;

export type MapMarkerLevelsInput = {
  api: BespottedApi;
  // The post counts per city and their loads (useMapCountry).
  mapCities: CountryCities | null;
  refreshMapCities: () => void;
  prefetchCityPoints: (city: MapCityTarget) => void;
  spots: SpotWithMetrics[];
  // The base map's meeting places (useTilePlaces).
  places: HubPlace[];
  size: ViewSize | null;
  // The map's own min zoom (all of Poland clear of what floats over it): the
  // country level measures its merges there, as the web does with
  // map.getMinZoom(), so two cities never cover each other at that zoom.
  minZoom: number | null;
  startZoom: number;
  language: AppLanguage;
  // The pins' clock (usePinClock).
  clock: number;
};

// The city with posts nearest the middle of the view, among those in it.
export function cityNearCenter(cities: readonly (MapCityTarget & { count?: number })[], rest: Pick<MapRest, "center" | "bounds">) {
  const [west, south, east, north] = rest.bounds;
  let nearest: MapCityTarget | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const city of cities) {
    if (city.longitude < west || city.longitude > east || city.latitude < south || city.latitude > north) continue;
    const distance = Math.hypot(city.longitude - rest.center[0], city.latitude - rest.center[1]);
    if (distance < nearestDistance) {
      nearest = city;
      nearestDistance = distance;
    }
  }
  return nearest;
}

export const levelScaleOf = (size: ViewSize | null, minZoom: number | null = null): LevelScale => {
  if (!size) return NO_SCALE;
  return {
    minZoom: minZoom ?? countryCamera(size.width, size.height)?.minZoom ?? 0,
    cityZoom: cityMinZoom(size.width, size.height),
  };
};

// The map's levels as on the web: the operator's places, the post counts per
// city for the country level, the groups of the levels and the level shown.
export function useMapMarkerLevels(input: MapMarkerLevelsInput) {
  const { api, mapCities, refreshMapCities, prefetchCityPoints, spots, size } = input;
  const { placeHubOverrides } = usePlaceHubOverrides(api);
  const width = size?.width ?? 0;
  const height = size?.height ?? 0;
  const { minZoom } = input;
  const scale = useMemo(() => levelScaleOf(width && height ? { width, height } : null, minZoom), [height, minZoom, width]);
  const layouts = useLevelLayouts({ spots, places: input.places, overrides: placeHubOverrides, cities: mapCities, scale });
  const { level, onCamera } = useMapLevel(layouts, input.startZoom);
  const source = useLevelSource(layouts, level, input.language, input.clock);
  useFarLevels(layouts, level);

  // Counts older than a minute load again when the map comes back to the
  // country, and the shell learns that the cities replace the posts.
  useEffect(() => {
    const country = level === "country";
    countryView.setShown(country);
    if (country) refreshMapCities();
  }, [level, refreshMapCities]);
  useEffect(() => () => countryView.setShown(false), []);

  const approach = useRef({ level, mapCities, prefetchCityPoints });
  approach.current = { level, mapCities, prefetchCityPoints };
  useEffect(
    () =>
      mapView.subscribeRest(() => {
        const rest = mapView.getRest();
        const { level: shown, mapCities: cities, prefetchCityPoints: prefetch } = approach.current;
        if (!rest || shown !== "country" || !cities || rest.zoom < levelStartZoom("areas") - APPROACH_ZOOMS) return;
        const city = cityNearCenter(cities.cities, rest);
        if (city) prefetch(city);
      }),
    [],
  );

  return { layout: layouts.get(level), layouts, level, onCamera, scale, source, spread: layouts.spread(level) };
}
