import { Layer } from "./StableLayer";
import type { FilterSpecification } from "@maplibre/maplibre-gl-style-spec";
import React from "react";

import { PLACE_HUB_POI_FILTER } from "../placeHubPoi";
import { PLACE_HUB_MIN_ZOOM } from "../placeHubs";
import { PLACE_SOURCE, PLACE_SOURCE_LAYER } from "../tilePlaces";

export const TILE_PLACE_PROBE = "bespotted-tile-places";

// An invisible layer on the base map's own place tiles, so the map can be
// asked which meeting places are in view (useTilePlaces) without loading the
// tiles twice. Circles never collide, so every place in view is there.
export function TilePlaceProbe() {
  return (
    <Layer
      id={TILE_PLACE_PROBE}
      type="circle"
      source={PLACE_SOURCE}
      source-layer={PLACE_SOURCE_LAYER}
      minzoom={PLACE_HUB_MIN_ZOOM}
      filter={PLACE_HUB_POI_FILTER as FilterSpecification}
      paint={{ "circle-radius": 1, "circle-opacity": 0, "circle-stroke-width": 0 }}
    />
  );
}
