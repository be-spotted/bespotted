import type { CameraRef } from "@maplibre/maplibre-react-native";
import { useCallback, useMemo, useRef, type RefObject } from "react";

import type { FeedSheetLevel, Spot } from "../../../app/types";
import type { BespottedApi } from "../../../lib/api/client";
import type { MapCoverage } from "../feed/mapSpotStore";
import { useMapCitiesInStore } from "../feed/useMapCities";
import { cityCamera } from "../groupCamera";
import type { MapCamera } from "../navigation/phoneState";
import type { MapCity } from "./levelPress";
import { mapView } from "./mapViewStore";
import { useCountryReturn } from "./useCountryReturn";

const CITY_FLY_MS = 800;

export type MapCountryInput = {
  api: BespottedApi;
  camera: RefObject<CameraRef | null>;
  demo: boolean;
  readOnlyGuest: boolean;
  activeHubId: string;
  feedFollowingOnly: boolean;
  hideOfficialPosts: boolean;
  feedSheetLevel: FeedSheetLevel;
  // The feed's first page is in; the city counts never compete with it.
  mapPostsReady: boolean;
  ingestCityPoints: (points: Spot[], coverage: MapCoverage) => void;
  snapFeedSheet: (level: FeedSheetLevel) => void;
};

// The country level (webapp useMapCities and useCountryCity): the post counts
// per city, a city's posts fetched ahead, and a city opened from its square,
// row or card, which keeps the country camera for Back.
export function useMapCountry(input: MapCountryInput) {
  const latest = useRef(input);
  latest.current = input;
  const { api, demo, readOnlyGuest, activeHubId, feedFollowingOnly, hideOfficialPosts, mapPostsReady, ingestCityPoints } = input;
  const preferences = useMemo(() => ({ hideOfficialPosts }), [hideOfficialPosts]);
  const cities = useMapCitiesInStore({ api, demo, readOnlyGuest, activeHubId, feedFollowingOnly, preferences, mapPostsReady, ingestCityPoints });
  const flyTo = useCallback(
    ({ center, zoom }: MapCamera) => void latest.current.camera.current?.flyTo({ center, zoom, duration: CITY_FLY_MS }),
    [],
  );
  const { countryReturn, openCountryCity, returnToCountry } = useCountryReturn(flyTo);
  const { prefetchCityPoints } = cities;
  // A city's square moves the map itself (levelPress); a row or a card flies.
  const openCity = useCallback(
    (city: MapCity) => {
      prefetchCityPoints(city);
      openCountryCity();
    },
    [openCountryCity, prefetchCityPoints],
  );
  const showCountryCity = useCallback(
    (city: MapCity) => {
      const { camera, feedSheetLevel, snapFeedSheet } = latest.current;
      openCity(city);
      // On a phone the city is seen on the map, not under the list.
      if (feedSheetLevel === "full") snapFeedSheet("peek");
      mapView.followNextMove();
      const target = cityCamera(city, mapView.getRest()?.zoom ?? 0);
      camera.current?.flyTo({ center: target.center, zoom: target.zoom, duration: CITY_FLY_MS });
    },
    [openCity],
  );
  return { ...cities, countryReturn, openCountryCity: openCity, returnToCountry, showCountryCity };
}
