import type { PlaceSearchSuggestion } from "../../../app/types";
import { DISCOVERY_RADIUS_KM } from "../../../lib/configConstants";
import { haversineKm } from "../feed/spotMetrics";

// Posts can fill the list, but a few map places always stay on it.
export const RESERVED_PLACE_SLOTS = 3;

// One row per place: the same name and area close together is one place.
export const uniqueNearbyPlaces = (places: PlaceSearchSuggestion[]) => {
  const kept: PlaceSearchSuggestion[] = [];
  for (const item of places) {
    const key = `${item.title}|${item.subtitle ?? ""}`.toLowerCase();
    const duplicate = kept.some(
      (other) =>
        `${other.title}|${other.subtitle ?? ""}`.toLowerCase() === key &&
        Math.abs(other.coordinate[0] - item.coordinate[0]) < 0.015 &&
        Math.abs(other.coordinate[1] - item.coordinate[1]) < 0.01,
    );
    if (!duplicate) kept.push(item);
  }
  return kept;
};

// Places near the visible map first, in the geocoder's order (it already
// weighs the match and the distance); places farther than the discovery
// radius after them, nearest first. A match in another city stays findable
// but never leads. This runs on the device: the request itself may only lean
// to the shared position, never to a map centre that can sit on the exact one.
export const nearbyPlacesFirst = (places: PlaceSearchSuggestion[], origin: readonly [number, number]) => {
  const ranked = places.map((place) => ({
    place,
    km: haversineKm({ longitude: place.coordinate[0], latitude: place.coordinate[1] }, origin),
  }));
  const far = ranked.filter((item) => item.km > DISCOVERY_RADIUS_KM).sort((a, b) => a.km - b.km);
  return [...ranked.filter((item) => item.km <= DISCOVERY_RADIUS_KM), ...far].map((item) => item.place);
};
