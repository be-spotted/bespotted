import { GeoJSONSource } from "@maplibre/maplibre-react-native";
import type { FilterSpecification } from "@maplibre/maplibre-gl-style-spec";
import React, { useMemo } from "react";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { spotPinLook } from "../spotPin";
import { SPOT_PIN_SCALE, spotPinProperties } from "../spotPinFeatures";
import { OPEN_PIN_SCALE } from "./overlayHits";
import { PIN_PICTURE_SIZE, pinPictureProperties } from "./pinPictures";
import { upright, words } from "./SpotMarkerLayers";
import { Layer } from "./StableLayer";

const EMPTY = JSON.stringify({ type: "FeatureCollection", features: [] });
const HAS_PICTURE = ["has", "pinPicture"] as FilterSpecification;
const HAS_BADGE = ["has", "pinBadge"] as FilterSpecification;
const ICON_SIZE = SPOT_PIN_SCALE * OPEN_PIN_SCALE;

type OpenSpotSourceProps = {
  // The open post, or null: the source and its layers stay on the map.
  spot: SpotWithMetrics | null;
  offset: [number, number];
  language: AppLanguage;
  // Counts up when a pin's face changes by time alone (usePinClock).
  clock: number;
  showText: boolean;
};

// The open post's pin, larger than the others and drawn by the map itself, so
// it never moves apart from the map. It has no motion of its own.
// The layers scale every offset with the pin, the fan-out too, so the fan-out
// goes in divided by the open scale.
export const OpenSpotSource = React.memo(function OpenSpotSource({ clock, language, offset, showText, spot }: OpenSpotSourceProps) {
  const [dx, dy] = offset;
  const json = useMemo(() => {
    if (!spot) return EMPTY;
    const look = spotPinLook(spot, Date.now(), language);
    const spread: [number, number] = [dx / OPEN_PIN_SCALE, dy / OPEN_PIN_SCALE];
    return JSON.stringify({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          id: spot.id,
          properties: { spotId: spot.id, ...spotPinProperties(look, spread), ...pinPictureProperties(spot, look, spread) },
          geometry: { type: "Point", coordinates: [spot.longitude, spot.latitude] },
        },
      ],
    });
  }, [clock, dx, dy, language, spot]);
  return (
    <GeoJSONSource id="open-spot" data={json}>
      <Layer
        id="open-spot-body"
        type="symbol"
        layout={{
          ...upright,
          "icon-size": ICON_SIZE,
          "icon-image": ["get", "pinImage"],
          "icon-anchor": "bottom",
          "icon-offset": ["get", "pinIconOffset"],
          ...(showText
            ? {
                ...words,
                "text-field": ["get", "pinText"],
                "text-size": ["*", ["get", "pinTextSize"], OPEN_PIN_SCALE],
                "text-offset": ["get", "pinTextOffset"],
              }
            : {}),
        }}
        paint={{ "text-color": ["get", "pinTextColor"] }}
      />
      <Layer
        id="open-spot-picture"
        type="symbol"
        filter={HAS_PICTURE}
        layout={{
          ...upright,
          "icon-image": ["get", "pinPicture"],
          "icon-size": PIN_PICTURE_SIZE * OPEN_PIN_SCALE,
          "icon-anchor": "center",
          "icon-offset": ["get", "pinPictureOffset"],
        }}
      />
      <Layer
        id="open-spot-frame"
        type="symbol"
        filter={HAS_PICTURE}
        layout={{ ...upright, "icon-size": ICON_SIZE, "icon-image": ["get", "pinFrame"], "icon-anchor": "bottom", "icon-offset": ["get", "pinIconOffset"] }}
      />
      <Layer
        id="open-spot-badge"
        type="symbol"
        filter={HAS_BADGE}
        layout={{ ...upright, "icon-size": ICON_SIZE, "icon-image": ["get", "pinBadge"], "icon-anchor": "center", "icon-offset": ["get", "pinBadgeOffset"] }}
      />
    </GeoJSONSource>
  );
});
