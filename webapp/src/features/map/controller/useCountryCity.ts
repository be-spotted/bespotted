import { useCallback, useState, type MutableRefObject, type RefObject } from "react";

import { groupOpenZoom } from "@shared/features/map/mapLevels";

import type { MapControls } from "../MapLayerSection";
import type { MapCityTarget } from "@shared/features/map/feed/useMapCities";
import type { MapCamera } from "@shared/features/map/navigation/phoneState";
import { useStableCallback } from "@shared/lib/useStableCallback";

const FLY_MS = 800;

type CountryCityInput = {
  mapRef: RefObject<MapControls | null>;
  feedFollowsNextMoveRef: MutableRefObject<boolean>;
  prefetchCityPoints: (city: MapCityTarget) => void;
  wide: boolean;
  feedSheetLevel: string;
  showFeedLevel: (level: "peek") => void;
};

// Opening a city from the country level (its row, card or square) flies into
// it, where its square splits into areas, and the feed follows it there. The
// country camera is kept, so Back returns to the whole country.
export function useCountryCity({
  mapRef,
  feedFollowsNextMoveRef,
  prefetchCityPoints,
  wide,
  feedSheetLevel,
  showFeedLevel,
}: CountryCityInput) {
  const [countryReturn, setCountryReturn] = useState<MapCamera | null>(null);
  const openCountryCity = useStableCallback((city: MapCityTarget) => {
    const map = mapRef.current;
    if (!map) return;
    prefetchCityPoints(city);
    feedFollowsNextMoveRef.current = true;
    setCountryReturn(map.getCamera());
    // On a phone the city is seen on the map, not under the list.
    if (!wide && feedSheetLevel === "full") showFeedLevel("peek");
    map.flyTo({
      center: [city.longitude, city.latitude],
      zoom: Math.max(map.getZoom(), groupOpenZoom("country")),
      duration: FLY_MS,
      fly: true,
    });
  });
  const returnToCountry = useCallback(() => {
    setCountryReturn(null);
    if (countryReturn) mapRef.current?.flyTo({ center: countryReturn.center, zoom: countryReturn.zoom, duration: FLY_MS, fly: true });
  }, [countryReturn, mapRef]);
  // Zoomed back out by hand: nothing is left to return to.
  const clearCountryReturn = useCallback(() => setCountryReturn(null), []);
  return { countryReturn, openCountryCity, returnToCountry, clearCountryReturn };
}
