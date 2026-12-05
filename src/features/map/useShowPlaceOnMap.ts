import { useCallback, type Dispatch, type SetStateAction } from "react";
import { Keyboard } from "react-native";

import type { PlaceSearchSuggestion } from "../../app/types";
import type { MapCamera } from "./location/useMapLocation";
import type { TrackEvent } from "./session/useMapSession";
import { mapPlaceChoice } from "./feed/mapPlaceChoice";
import { mapView } from "./view/mapViewStore";

type LngLat = [number, number];

export type ShowPlaceOnMapInput = {
  camera: MapCamera;
  noteLocationInteraction: () => void;
  placing: boolean;
  setCenter: (center: LngLat) => void;
  setDraftCoordinate: Dispatch<SetStateAction<LngLat>>;
  setDraftPlaceName: (name: string) => void;
  setSearchExpanded: Dispatch<SetStateAction<boolean>>;
  setSearchFocused: Dispatch<SetStateAction<boolean>>;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  setSearchedPlace: Dispatch<SetStateAction<LngLat | null>>;
  track: TrackEvent;
};

export function useShowPlaceOnMap({ camera, noteLocationInteraction, placing, setCenter, setDraftCoordinate, setDraftPlaceName, setSearchExpanded, setSearchFocused, setSearchQuery, setSearchedPlace, track }: ShowPlaceOnMapInput) {
  const applyPlaceSuggestion = useCallback(
    (suggestion: PlaceSearchSuggestion, source: "suggestion" | "submit") => {
      noteLocationInteraction();
      Keyboard.dismiss();
      mapPlaceChoice.chose();
      setSearchFocused(false);
      setSearchExpanded(false);
      setSearchQuery(suggestion.title);
      setSearchedPlace(suggestion.coordinate);
      setCenter(suggestion.coordinate);
      if (placing) {
        setDraftCoordinate(suggestion.coordinate);
        setDraftPlaceName(suggestion.title);
      }
      // A place picked on purpose: the feed follows the map there at once.
      if (!placing) mapView.followNextMove();
      camera.current?.flyTo({
        center: suggestion.coordinate,
        zoom: 15,
        duration: 650,
      });
      track("map_search_resolved", { source });
    },
    [noteLocationInteraction, placing, setDraftCoordinate, setDraftPlaceName, track],
  );
  return { applyPlaceSuggestion };
}
