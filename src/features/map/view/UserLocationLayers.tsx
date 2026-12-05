import { GeoJSONSource } from "@maplibre/maplibre-react-native";
import { Layer } from "./StableLayer";
import type { FeatureCollection, Point } from "geojson";
import React, { useMemo } from "react";

import { useUiTheme } from "../../../ui/theme/UiTheme";

export const RING_RADIUS = 14;
const RING_OPACITY = 0.2;
const DOT_RADIUS = 6;
const DOT_BORDER = 2;

// The person's position: an accent dot with a canvas-coloured border and a
// soft accent ring (docs/UI_GUIDELINES.md "Map language"). Map layers, so it
// is always drawn at its place, never left in a corner while a view waits
// for its position.
export const UserLocationLayers = React.memo(function UserLocationLayers({ position }: { position: [number, number] | null }) {
  const { colors } = useUiTheme();
  const data = useMemo<FeatureCollection<Point>>(
    () => ({
      type: "FeatureCollection",
      features: position ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: position } }] : [],
    }),
    [position],
  );
  return (
    <GeoJSONSource id="user-location" data={data}>
      <Layer
        id="user-location-ring"
        type="circle"
        paint={{ "circle-radius": RING_RADIUS, "circle-color": colors.accent, "circle-opacity": RING_OPACITY, "circle-pitch-alignment": "map" }}
      />
      <Layer
        id="user-location-dot"
        type="circle"
        paint={{
          "circle-radius": DOT_RADIUS,
          "circle-color": colors.accent,
          "circle-stroke-width": DOT_BORDER,
          "circle-stroke-color": colors.canvas,
        }}
      />
    </GeoJSONSource>
  );
});
