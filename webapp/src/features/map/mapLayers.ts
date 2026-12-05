import type { Map as MaplibreMap } from "maplibre-gl";
import type { FeatureCollection, Point } from "geojson";

import type { SpotFeatures } from "./levelFeatures";
import { forgetPinImages, PIN_ANCHOR_OFFSET } from "./spotPinImages";

export const SPOT_SOURCE_ID = "spots";
export const SPOT_BODY_LAYERS = ["spot-pin-body"];
export const CLUSTER_BODY_LAYER = "spot-hub-body";

// Dimmed enough that the draft pin stands out, clear enough to read as context.
export const PLACING_OPACITY = 0.7;

// Icon offsets are multiplied by the icon size, like the spread itself.
export const pinOffsetOf = ([x, y] = [0, 0]): [number, number] => [x, PIN_ANCHOR_OFFSET + y];
const PIN_OFFSET = pinOffsetOf();

export const pinOffsetExpression = (pinOffsets: [number, number][]) =>
  (pinOffsets.length === 0
    ? ["literal", PIN_OFFSET]
    : [
        "match",
        ["get", "pinSlot"],
        ...pinOffsets.flatMap((offset, slot) => [slot, ["literal", offset]]),
        ["literal", PIN_OFFSET],
      ]) as never;

// A feature of another map level stays in the source, laid out, with its
// opacity at 0, so a level switch is a feature state change, drawn in the
// same frame as the hub markers swap (see levelFeatures). A feature whose copy
// moves over the map is hidden the same way (see groupTransitions), and so is
// the pin of a post just published until it lands (see pinLanding).
const shownOpacity = (level: number) =>
  [
    "*",
    ["coalesce", ["feature-state", "shown"], 1],
    ["case", ["boolean", ["feature-state", "off"], false], 0, 1],
    ["case", ["boolean", ["feature-state", "moving"], false], 0, 1],
    ["case", ["boolean", ["feature-state", "landing"], false], 0, 1],
    level,
  ] as never;

// A new data-driven value reloads the source, which is fine for this rare switch.
// A marker opening only changes feature state, see pinFades.
export const applyPlacingOpacity = (map: MaplibreMap, placing: boolean) => {
  for (const layer of [...SPOT_BODY_LAYERS, CLUSTER_BODY_LAYER]) {
    if (map.getLayer(layer)) {
      map.setPaintProperty(layer, "icon-opacity", shownOpacity(placing ? PLACING_OPACITY : 1));
    }
  }
};

export const applyPinScale = (map: MaplibreMap, scale: number) => {
  for (const layer of [...SPOT_BODY_LAYERS, CLUSTER_BODY_LAYER]) {
    if (map.getLayer(layer)) map.setLayoutProperty(layer, "icon-size", scale);
  }
};

export const upright = (scale: number) => ({
  "icon-allow-overlap": true,
  "icon-ignore-placement": true,
  "icon-pitch-alignment": "viewport",
  "icon-rotation-alignment": "viewport",
  "icon-anchor": "bottom",
  "icon-offset": PIN_OFFSET,
  "icon-size": scale,
}) as const;

// Mirrors the layers in src/features/map/view from the app.
export const ensureSpotLayers = (
  map: MaplibreMap,
  data: SpotFeatures,
  placing: boolean,
  scale: number,
) => {
  const source = map.getSource(SPOT_SOURCE_ID) as
    | { setData: (value: FeatureCollection<Point>) => void }
    | undefined;
  if (source) {
    source.setData(data);
    map.setLayoutProperty("spot-pin-body", "icon-offset", pinOffsetExpression(data.pinOffsets));
    // Before the first draw the data is empty while the pins are painted ahead.
    if (data.features.length) forgetPinImages(map, new Set(data.features.map((feature) => String(feature.properties?.pinImage))));
    return;
  }
  map.addSource(SPOT_SOURCE_ID, { type: "geojson", data });
  map.addLayer({
    id: "spot-pin-body",
    type: "symbol",
    source: SPOT_SOURCE_ID,
    filter: ["==", ["get", "kind"], "pin"] as never,
    layout: {
      ...upright(scale),
      "icon-image": ["get", "pinImage"],
      "icon-offset": pinOffsetExpression(data.pinOffsets),
    } as never,
  });
  map.addLayer({
    id: CLUSTER_BODY_LAYER,
    type: "symbol",
    source: SPOT_SOURCE_ID,
    filter: ["==", ["get", "kind"], "group"] as never,
    layout: { ...upright(scale), "icon-image": ["get", "pinImage"] } as never,
  });
  applyPlacingOpacity(map, placing);
};
