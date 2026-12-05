import { useMemo } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import { hubReachMeters, type HubPlace } from "@shared/features/map/placeHubs";

import { useHubCircleLayer, type HubCircle } from "./hubCircleLayers";
import { useHubMarkerClass } from "./useHubMarkerClass";

const RANGE_SET = "hub-range";

// While a new post is written: the reach of the place its pin falls into, and
// that place's hub marker lifted out of the dimmed ones.
export function useDraftHubRange(map: MaplibreMap | null, place: HubPlace | null, colorKey: string) {
  const circles = useMemo<HubCircle[]>(
    () =>
      place
        ? [{ latitude: place.latitude, longitude: place.longitude, radiusMeters: hubReachMeters(place) }]
        : [],
    [place],
  );
  useHubCircleLayer(map, RANGE_SET, "range", circles, colorKey);

  useHubMarkerClass(map, place ? `place:${place.id}` : null, "is-target");
}
