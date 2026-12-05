import { useCallback, useRef } from "react";

import type { HubSearchSuggestion, SearchSuggestion, SpotSearchSuggestion } from "../../../app/types";
import type { MapCamera } from "../location/useMapLocation";
import { PLACE_HUB_MIN_ZOOM } from "../placeHubs";
import { mapPlaceChoice } from "../feed/mapPlaceChoice";
import type { MapGroup } from "../view/levelPress";
import { mapHubs } from "./mapHubs";
import { returnsToSearch } from "./searchReturn";
import { useSuggestionSelection, type SuggestionSelectionInput } from "./useSuggestionSelection";

// webapp useSearchSelection: a zoom inside the hub band, so the hub marker
// shows when the map lands, and the post's own zoom.
const HUB_ZOOM = PLACE_HUB_MIN_ZOOM + 1;
const SPOT_ZOOM = 16;
const FLY_MS = 520;

export type MapSearchSelectionInput = Omit<SuggestionSelectionInput, "focusSpotSuggestion" | "openHubSuggestion"> & {
  camera: MapCamera;
  noteLocationInteraction: () => void;
  // The map's own place panel (useMapGroupOpen).
  openSpotGroup: (group: MapGroup) => void;
  searchQuery: string;
};

// Picking a search result on the phone: a place moves the map, a hub moves it
// and opens its posts, a post moves it and opens the post, a person opens the
// profile, a tag its list. Only a place makes the feed follow
// (useShowPlaceOnMap): a feed narrowed to the hub would close its panel.
export function useMapSearchSelection(c: MapSearchSelectionInput) {
  const { camera, noteLocationInteraction, openSpotGroup, setSearchExpanded, setSearchQuery } = c;
  const query = useRef(c.searchQuery);
  query.current = c.searchQuery;

  const flyTo = useCallback(
    (center: [number, number], zoom: number) => {
      noteLocationInteraction();
      mapPlaceChoice.chose();
      camera.current?.flyTo({ center, zoom, duration: FLY_MS });
    },
    [camera, noteLocationInteraction],
  );
  const focusSpotSuggestion = useCallback((suggestion: SpotSearchSuggestion) => flyTo(suggestion.coordinate, SPOT_ZOOM), [flyTo]);
  const openHubSuggestion = useCallback(
    (suggestion: HubSearchSuggestion) => {
      flyTo(suggestion.coordinate, HUB_ZOOM);
      const group = mapHubs.find(suggestion.id);
      if (group) openSpotGroup(group);
    },
    [flyTo, openSpotGroup],
  );

  const { selectSearchSuggestion: select } = useSuggestionSelection({ ...c, focusSpotSuggestion, openHubSuggestion });

  const selectSearchSuggestion = useCallback(
    (suggestion: SearchSuggestion) => {
      const typed = query.current;
      select(suggestion);
      if (!returnsToSearch(suggestion)) return;
      setSearchQuery(typed);
      setSearchExpanded(true);
    },
    [select, setSearchExpanded, setSearchQuery],
  );

  return { selectSearchSuggestion };
}
