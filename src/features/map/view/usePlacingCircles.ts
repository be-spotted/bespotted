import { useCallback, useMemo, useSyncExternalStore } from "react";

import type { BespottedApi } from "../../../lib/api/client";
import { draftPlaceAt, useDraftHubPlace, type LoadedPlaces } from "../useDraftHubPlace";
import { usePlaceHubOverrides } from "../usePlaceHubOverrides";
import { mapPlaces } from "./mapPlacesStore";
import { placingCircleShapes, type PlacingCircleShapes } from "./placingCircleShapes";

type PlacingCirclesInput = {
  api: BespottedApi;
  coordinate: [number, number];
  placing: boolean;
};

export type PlacingCircles = {
  shapes: PlacingCircleShapes | null;
  // Hubs whose name a circle's label already gives.
  namedByCircle: ReadonlySet<string>;
  // The place a post at this point goes to, as a key: a dragged pin reports
  // only when it crosses into another place.
  placeKeyAt: (coordinate: [number, number]) => string | null;
};

const NONE: ReadonlySet<string> = new Set();
const NO_PLACES: LoadedPlaces = { places: [], area: null };
const noPlaces = () => NO_PLACES;
const stayQuiet = () => () => undefined;

// The circles of places around a post being placed, and the place its pin
// is over at any point while it is dragged.
export function usePlacingCircles({ api, coordinate, placing }: PlacingCirclesInput): PlacingCircles {
  const { placeHubOverrides } = usePlaceHubOverrides(api);
  // The map reads new places at every pan: only a pin being placed follows them.
  const loaded = useSyncExternalStore(placing ? mapPlaces.subscribe : stayQuiet, placing ? mapPlaces.get : noPlaces);
  const { draftHubPlace } = useDraftHubPlace({ draftCoordinate: coordinate, mapPlaceHubs: loaded, placeHubOverrides, placing });
  const shapes = useMemo(
    () => (placing ? placingCircleShapes(coordinate, placeHubOverrides, draftHubPlace) : null),
    [coordinate, draftHubPlace, placeHubOverrides, placing],
  );
  const namedByCircle = useMemo(
    () => (shapes ? new Set([...shapes.circledHubIds, ...(draftHubPlace ? [`place:${draftHubPlace.id}`] : [])]) : NONE),
    [draftHubPlace, shapes],
  );
  const placeKeyAt = useCallback(
    (point: [number, number]) => draftPlaceAt(point, mapPlaces.get(), placeHubOverrides)?.id ?? null,
    [placeHubOverrides],
  );
  return { shapes, namedByCircle, placeKeyAt };
}
