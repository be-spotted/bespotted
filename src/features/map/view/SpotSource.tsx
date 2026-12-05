import { GeoJSONSource } from "@maplibre/maplibre-react-native";
import type { FeatureCollection, Point } from "geojson";
import React, { useMemo } from "react";

import { SpotMarkerLayers } from "./SpotMarkerLayers";

type SourceProps = React.ComponentProps<typeof GeoJSONSource>;

type SpotSourceProps = React.ComponentProps<typeof SpotMarkerLayers> & {
  data: FeatureCollection<Point>;
  onPress: NonNullable<SourceProps["onPress"]>;
};

export const SPOT_HITBOX = { top: 18, left: 18, right: 18, bottom: 18 };

// Every level's pins and squares and the layers that draw them. The source
// turns its data into JSON on every render, so the text is kept while the
// data is the same, and the whole source stays out of the map's renders.
export const SpotSource = React.memo(function SpotSource({ data, onPress, ...layers }: SpotSourceProps) {
  const json = useMemo(() => JSON.stringify(data), [data]);
  return (
    <GeoJSONSource id="spots" data={json} hitbox={SPOT_HITBOX} onPress={onPress}>
      <SpotMarkerLayers {...layers} />
    </GeoJSONSource>
  );
});
