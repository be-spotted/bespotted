import type {
  HubSearchSuggestion,
  PlaceSearchSuggestion,
  ProfileSearchSuggestion,
  SearchSuggestion,
  SpotSearchSuggestion,
  TopicSearchSuggestion,
} from "../../../app/types";
import { nearbySameName } from "../../search/photonSuggestion";

export type SuggestionGroups = {
  profiles: ProfileSearchSuggestion[];
  hubs: HubSearchSuggestion[];
  topics?: TopicSearchSuggestion[];
  spots: SpotSearchSuggestion[];
  places: PlaceSearchSuggestion[];
};

// People, then hubs, then tags, then posts, then map places, up to the limit. Map places
// keep up to reservedPlaces slots, so a long list of posts never pushes every
// place off the list.
export function orderSearchSuggestions(
  { profiles, hubs, topics = [], spots, places }: SuggestionGroups,
  limit: number,
  reservedPlaces = 0,
): SearchSuggestion[] {
  // A map place that is one of our own places shows once, as ours; an own
  // place without posts yet borrows the map's line under its name.
  const ownPlaces = hubs.map((hub) => {
    if (hub.subtitle) return hub;
    const twin = places.find((place) => nearbySameName(place, hub));
    return twin ? { ...hub, subtitle: twin.subtitle } : hub;
  });
  const mapPlaces = places.filter((place) => !hubs.some((hub) => nearbySameName(place, hub)));
  const placeSlots = Math.min(reservedPlaces, mapPlaces.length, limit);
  const ahead = [...profiles, ...ownPlaces, ...topics, ...spots].slice(0, limit - placeSlots);
  return [...ahead, ...mapPlaces.slice(0, limit - ahead.length)];
}
