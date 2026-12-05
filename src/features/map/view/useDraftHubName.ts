import type { BespottedApi } from "../../../lib/api/client";
import { useDraftHubPlace } from "../useDraftHubPlace";
import { usePlaceHubOverrides } from "../usePlaceHubOverrides";
import { useLoadedMapPlaces } from "./mapPlacesStore";

export type DraftHubNameInput = {
  api: BespottedApi;
  draftCoordinate: [number, number];
  placing: boolean;
};

// The place a new post's pin lands in, for the composer's place row.
export function useDraftHubName({ api, draftCoordinate, placing }: DraftHubNameInput) {
  const { placeHubOverrides } = usePlaceHubOverrides(api);
  const loadedPlaces = useLoadedMapPlaces();
  return useDraftHubPlace({ draftCoordinate, mapPlaceHubs: loadedPlaces, placeHubOverrides, placing });
}
