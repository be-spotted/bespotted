import { Layer } from "./StableLayer";
import type { ExpressionSpecification, FilterSpecification } from "@maplibre/maplibre-gl-style-spec";
import React from "react";

import type { MapLevel } from "../mapLevels";
import { PIN_BACK_OPACITY, SPOT_PIN, SPOT_PIN_COLORS } from "../spotPin";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";
import { PIN_DEPTHS, type PinDepth } from "./pinDepth";
import { PIN_PICTURE_SIZE } from "./pinPictures";

const FONT = ["Noto Sans Bold"];
// The other posts stay as context while a new one is placed, as on the web.
const PLACING_OPACITY = 0.7;
const FADE = { duration: 300, delay: 0 };
const TIP_OFFSET = SPOT_PIN.HEIGHT - SPOT_PIN.TIP;

export const upright = {
  "icon-allow-overlap": true,
  "icon-ignore-placement": true,
  "icon-pitch-alignment": "viewport",
  "icon-rotation-alignment": "viewport",
  "icon-size": SPOT_PIN_SCALE,
} as const;

export const words = {
  "text-allow-overlap": true,
  "text-ignore-placement": true,
  "text-pitch-alignment": "viewport",
  "text-rotation-alignment": "viewport",
  "text-anchor": "center",
  "text-font": FONT,
} as const;

export const SPOT_HUB_LAYER = "spot-hub-body";
const pinLayerId = (part: "body" | "picture" | "frame" | "badge", depth: number) =>
  depth ? `spot-pin-${part}-${depth}` : `spot-pin-${part}`;
// The pins' bodies at every depth, for a query of the pins on screen.
export const SPOT_PIN_LAYERS = Array.from({ length: PIN_DEPTHS }, (_, depth) => pinLayerId("body", depth));

// The square a city row or card points at grows, as a hovered square on the web.
const HIGHLIGHT_SCALE = 1.14;

type SpotMarkerLayersProps = {
  highlightedGroupId: string | null;
  // Posts only: hubs and groups are what the map is organised around.
  dimmed: boolean;
  hiddenSpotIds: string[];
  // Squares a level switch's copies stand for while they move (groupTransit.ts).
  hiddenGroupIds: string[];
  // Overlapping pins in separate stacks of layers (pinDepth.ts).
  depth: PinDepth;
  level: MapLevel;
  placing: boolean;
  // The offline style has no fonts, and a symbol layer waiting for one would
  // never draw its icons either.
  showText: boolean;
};

export const pinOpacityOf = (placing: boolean, dimmed: boolean) =>
  placing ? PLACING_OPACITY : dimmed ? PIN_BACK_OPACITY : 1;

// Every level is in the source; the layers draw only the one shown.
const markerFilter = (level: MapLevel, ...extra: FilterSpecification[]): FilterSpecification =>
  ["all", ["==", ["get", "level"], level], ...extra] as FilterSpecification;

const without = (ids: string[]): FilterSpecification[] => (ids.length ? [["!", ["in", ["get", "spotId"], ["literal", ids]]] as FilterSpecification] : []);
const NOT_STACKED = ["!", ["has", "pinStack"]] as FilterSpecification;

const pinFilter = (level: MapLevel, ...extra: FilterSpecification[]) =>
  markerFilter(level, ["==", ["get", "kind"], "pin"] as FilterSpecification, ...extra);

const HAS_PICTURE = ["has", "pinPicture"] as FilterSpecification;
const HAS_BADGE = ["has", "pinBadge"] as FilterSpecification;

// Round pins for posts and squares for groups and places, drawn by the map
// itself so they never lag behind it, whatever the number of posts. A pin with
// a picture is the letter pin, its square picture over the face and a frame
// with a round hole over that: map layers cannot crop round, and a picture
// still loading or missing leaves the letter in view. Pins that overlap are
// drawn in separate stacks, the deepest first.
export function SpotMarkerLayers({ depth, dimmed, hiddenGroupIds, hiddenSpotIds, highlightedGroupId, level, placing, showText }: SpotMarkerLayersProps) {
  const grow: ExpressionSpecification | number = highlightedGroupId
    ? ["case", ["==", ["get", "groupId"], highlightedGroupId], HIGHLIGHT_SCALE, 1]
    : 1;
  const pinOpacity = pinOpacityOf(placing, dimmed);
  const hubOpacity = placing ? PLACING_OPACITY : 1;
  // The stacks are data (pinDepth.ts): a hidden pin is left out only by the
  // filter of the stack it is in, so the others keep theirs.
  const hidden = new Set(hiddenSpotIds);
  const hiddenBehind = depth.behind.map((ids) => ids.filter((id) => hidden.has(id)));
  const stacked = new Set(hiddenBehind.flat());
  const stacks = [
    [NOT_STACKED, ...without(hiddenSpotIds.filter((id) => !stacked.has(id)))],
    ...hiddenBehind.map((ids, index) => [["==", ["get", "pinStack"], index + 1] as FilterSpecification, ...without(ids)]),
  ];
  const fade = { "icon-opacity": pinOpacity, "icon-opacity-transition": FADE };
  return (
    <>
      <Layer
        id={SPOT_HUB_LAYER}
        type="symbol"
        filter={markerFilter(
          level,
          ["!=", ["get", "kind"], "pin"] as FilterSpecification,
          ...(hiddenGroupIds.length ? [["!", ["in", ["get", "groupId"], ["literal", hiddenGroupIds]]] as FilterSpecification] : []),
        )}
        layout={{
          ...upright,
          "icon-image": "spot-hub",
          "icon-size": ["*", SPOT_PIN_SCALE, grow],
          "icon-anchor": "bottom",
          "icon-offset": [0, TIP_OFFSET],
          ...(showText
            ? {
                ...words,
                "text-field": ["get", "count"],
                "text-size": ["*", ["get", "countSize"], grow],
                "text-offset": ["get", "countOffset"],
              }
            : {}),
        }}
        paint={{
          "icon-opacity": hubOpacity,
          "icon-opacity-transition": FADE,
          "text-opacity": hubOpacity,
          "text-opacity-transition": FADE,
          "text-color": SPOT_PIN_COLORS.onHub,
        }}
      />
      {stacks
        .map((stack, depthIndex) => (
          <React.Fragment key={depthIndex}>
            <Layer
              id={pinLayerId("body", depthIndex)}
              type="symbol"
              filter={pinFilter(level, ...stack)}
              layout={{
                ...upright,
                "icon-image": ["get", "pinImage"],
                "icon-anchor": "bottom",
                "icon-offset": ["get", "pinIconOffset"],
                ...(showText
                  ? {
                      ...words,
                      "text-field": ["get", "pinText"],
                      "text-size": ["get", "pinTextSize"],
                      "text-offset": ["get", "pinTextOffset"],
                    }
                  : {}),
              }}
              paint={{ ...fade, "text-opacity": pinOpacity, "text-opacity-transition": FADE, "text-color": ["get", "pinTextColor"] }}
            />
            <Layer
              id={pinLayerId("picture", depthIndex)}
              type="symbol"
              filter={pinFilter(level, ...stack, HAS_PICTURE)}
              layout={{
                ...upright,
                "icon-image": ["get", "pinPicture"],
                "icon-size": PIN_PICTURE_SIZE,
                "icon-anchor": "center",
                "icon-offset": ["get", "pinPictureOffset"],
              }}
              paint={fade}
            />
            <Layer
              id={pinLayerId("frame", depthIndex)}
              type="symbol"
              filter={pinFilter(level, ...stack, HAS_PICTURE)}
              layout={{ ...upright, "icon-image": ["get", "pinFrame"], "icon-anchor": "bottom", "icon-offset": ["get", "pinIconOffset"] }}
              paint={fade}
            />
            <Layer
              id={pinLayerId("badge", depthIndex)}
              type="symbol"
              filter={pinFilter(level, ...stack, HAS_BADGE)}
              layout={{ ...upright, "icon-image": ["get", "pinBadge"], "icon-anchor": "center", "icon-offset": ["get", "pinBadgeOffset"] }}
              paint={fade}
            />
          </React.Fragment>
        ))
        .reverse()}
    </>
  );
}
