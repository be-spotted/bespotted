import { useCallback } from "react";
import { Keyboard } from "react-native";

import type {
  HubSearchSuggestion,
  PlaceSearchSuggestion,
  SearchSuggestion,
  SpotSearchSuggestion,
  SpotWithMetrics,
} from "../../../app/types";
import { isLocalOnlySpot } from "../../spots/storage";
import type { TrackEvent } from "../session/useMapSession";

export type SuggestionSelectionInput = {
  applyPlaceSuggestion: (
    suggestion: PlaceSearchSuggestion,
    source: "suggestion",
  ) => unknown;
  focusSpotSuggestion?: (suggestion: SpotSearchSuggestion) => void;
  openHubSuggestion?: (suggestion: HubSearchSuggestion) => void;
  openProfile: (userId: string) => Promise<unknown>;
  openTopicHub: (topic: string) => void;
  openSpotDetail: (spot: SpotWithMetrics) => void;
  setSearchExpanded: (expanded: boolean) => void;
  setSearchFocused: (focused: boolean) => void;
  setSearchQuery: (query: string) => void;
  track: TrackEvent;
};

export function useSuggestionSelection({
  applyPlaceSuggestion,
  focusSpotSuggestion,
  openHubSuggestion,
  openProfile,
  openSpotDetail,
  openTopicHub,
  setSearchExpanded,
  setSearchFocused,
  setSearchQuery,
  track,
}: SuggestionSelectionInput) {
  const selectSearchSuggestion = useCallback(
    (suggestion: SearchSuggestion) => {
      if (suggestion.kind === "place") {
        track("map_search_suggestion_selected", { kind: "place" });
        applyPlaceSuggestion(suggestion, "suggestion");
        return;
      }
      Keyboard.dismiss();
      setSearchFocused(false);
      setSearchExpanded(false);
      setSearchQuery(suggestion.title);
      if (suggestion.kind === "profile") {
        track("map_search_suggestion_selected", { kind: "profile" });
        void openProfile(suggestion.id);
        return;
      }
      if (suggestion.kind === "hub") {
        track("map_search_suggestion_selected", { kind: "hub" });
        openHubSuggestion?.(suggestion);
        return;
      }
      if (suggestion.kind === "topic") {
        track("map_search_suggestion_selected", { kind: "topic" });
        openTopicHub(suggestion.topic);
        return;
      }
      focusSpotSuggestion?.(suggestion);
      track("map_search_suggestion_selected", {
        kind: "spot",
        local_only: isLocalOnlySpot(suggestion.spot),
      });
      openSpotDetail(suggestion.spot);
    },
    [
      applyPlaceSuggestion,
      focusSpotSuggestion,
      openHubSuggestion,
      openProfile,
      openSpotDetail,
      openTopicHub,
      setSearchExpanded,
      setSearchFocused,
      setSearchQuery,
      track,
    ],
  );

  return { selectSearchSuggestion };
}
