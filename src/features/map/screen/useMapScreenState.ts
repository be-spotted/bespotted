import { useCallback, useRef, useState } from "react";

import type { PlaceSearchSuggestion, Reply, SpotWithMetrics } from "../../../app/types";
import { DEFAULT_SPOT_TTL_HOURS, INITIAL_CENTER, NEARBY_HUB_ID } from "../../../lib/configConstants";
import { useSpotDraft } from "../../spots/useSpotDraft";
import { useMapSpotStore } from "../feed/useMapSpotStore";

// The map screen's own state: what is open, the feed list and the map's own
// posts beside it (useMapSpotStore), the search and the new post's draft. Every other part of the screen reads it from here.
export function useMapScreenState() {
  // The map's center is read when it is needed, never kept in state: a pan
  // that ends must not render the whole screen (device test 2 G05), as on the
  // web (MapCenter).
  const centerRef = useRef<[number, number]>(INITIAL_CENTER);
  const center = useCallback((): [number, number] => centerRef.current, []);
  const setCenter = useCallback((next: [number, number]) => {
    centerRef.current = next;
  }, []);
  const spotStore = useMapSpotStore();
  const [composer, setComposer] = useState(false);
  const [placing, setPlacing] = useState(false);
  const spotDraft = useSpotDraft(INITIAL_CENTER, DEFAULT_SPOT_TTL_HOURS);
  const [activeHubId, setActiveHubId] = useState(NEARBY_HUB_ID);
  const [feedFollowingOnly, setFeedFollowingOnly] = useState(false);
  const [selected, setSelected] = useState<SpotWithMetrics | null>(null);
  const [editingSpot, setEditingSpot] = useState<SpotWithMetrics | null>(null);
  const [replying, setReplying] = useState<SpotWithMetrics | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [replyBody, setReplyBody] = useState("");
  const [replyTarget, setReplyTarget] = useState<Reply | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchedPlace, setSearchedPlace] = useState<[number, number] | null>(null);
  const [placeSuggestions, setPlaceSuggestions] = useState<PlaceSearchSuggestion[]>([]);
  const [placeSuggestionsQuery, setPlaceSuggestionsQuery] = useState("");
  const [searchSuggestionsLoading, setSearchSuggestionsLoading] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  return {
    ...spotDraft,
    ...spotStore,
    center, setCenter,
    composer, setComposer,
    placing, setPlacing,
    activeHubId, setActiveHubId,
    feedFollowingOnly, setFeedFollowingOnly,
    selected, setSelected,
    editingSpot, setEditingSpot,
    replying, setReplying,
    replies, setReplies,
    replyBody, setReplyBody,
    replyTarget, setReplyTarget,
    searchQuery, setSearchQuery,
    searchFocused, setSearchFocused,
    searchExpanded, setSearchExpanded,
    searching, setSearching,
    searchedPlace, setSearchedPlace,
    placeSuggestions, setPlaceSuggestions,
    placeSuggestionsQuery, setPlaceSuggestionsQuery,
    searchSuggestionsLoading, setSearchSuggestionsLoading,
    settingsOpen, setSettingsOpen,
  };
}

