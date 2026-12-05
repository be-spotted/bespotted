import { useCallback } from "react";

import type { HubSearchSuggestion, SpotSearchSuggestion } from "@shared/app/types";
import { PLACE_HUB_MIN_ZOOM } from "@shared/features/map/placeHubs";
import {
  useSuggestionSelection,
  type SuggestionSelectionInput,
} from "@shared/features/map/search/useSuggestionSelection";

import type { MapControls } from "../MapLayerSection";
import type { SpotGroup } from "../spotCardElement";

// A zoom inside the hub band, so the hub marker shows when the map lands.
const HUB_ZOOM = PLACE_HUB_MIN_ZOOM + 1;

type SearchSelectionInput = Omit<SuggestionSelectionInput, "focusSpotSuggestion" | "openHubSuggestion"> & {
  choseMapPlace: () => void;
  mapRef: { current: MapControls | null };
  openSpotGroup: (group: SpotGroup) => void;
};

// Picking a search result. Runs after the spot group panel exists, since a
// hub result opens its post list the way tapping the hub marker does.
export function useSearchSelection(c: SearchSelectionInput) {
  const { choseMapPlace, mapRef, openSpotGroup } = c;

  const focusSpotSuggestion = useCallback(
    (suggestion: SpotSearchSuggestion) => {
      choseMapPlace();
      mapRef.current?.flyTo({ center: suggestion.coordinate, zoom: 16, duration: 520 });
    },
    [choseMapPlace, mapRef],
  );

  const openHubSuggestion = useCallback(
    (suggestion: HubSearchSuggestion) => {
      choseMapPlace();
      mapRef.current?.flyTo({ center: suggestion.coordinate, zoom: HUB_ZOOM, duration: 520 });
      if (!suggestion.spots.length) return;
      const [longitude, latitude] = suggestion.coordinate;
      openSpotGroup({ id: suggestion.id, name: suggestion.title, latitude, longitude, spots: suggestion.spots });
    },
    [choseMapPlace, mapRef, openSpotGroup],
  );

  return useSuggestionSelection({ ...c, focusSpotSuggestion, openHubSuggestion });
}
