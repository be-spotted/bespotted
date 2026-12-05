import { GeoJSONSource } from "@maplibre/maplibre-react-native";
import { Layer } from "./StableLayer";
import type { ExpressionSpecification, FilterSpecification } from "@maplibre/maplibre-gl-style-spec";
import React, { startTransition, useEffect, useMemo, useState } from "react";

import { SPOT_PIN, SPOT_PIN_COLORS } from "../spotPin";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";
import { SPOT_HITBOX } from "./SpotSource";
import { COPY_LAYERS, type CopyLayerMotion, type GroupTransit } from "./groupTransit";
import { PIN_PICTURE_SIZE } from "./pinPictures";

// The map eases from a value only once it has drawn it: the copies show at
// their start for a few frames before they are sent on.
export const TRANSIT_START_MS = 48;
// The copies are about 100 map layers, and MapLibre takes about 2 ms to add
// one on the UI thread: they are built a few at a time a moment after the
// start, so the start draws the map and the cards first and no frame waits on
// all of them. A switch before that builds the rest at once.
const COPIES_AFTER_MS = 3000;
const COPIES_STEP = 2;
const COPIES_STEP_MS = 100;

const FONT = ["Noto Sans Bold"];
const TIP_OFFSET = SPOT_PIN.HEIGHT - SPOT_PIN.TIP;
const EMPTY = JSON.stringify({ type: "FeatureCollection", features: [] });
const AT_ONCE = { duration: 0, delay: 0 };
const IDLE: CopyLayerMotion = { layer: "", duration: 0, translate: { from: [0, 0], to: [0, 0] }, alpha: { from: 0, to: 0, delay: 0, duration: 0 } };

const isPin: ExpressionSpecification = ["==", ["get", "kind"], "pin"];
const byPin = (pin: ExpressionSpecification, square: ExpressionSpecification | string | number[]): ExpressionSpecification =>
  ["case", isPin, pin, Array.isArray(square) && typeof square[0] === "number" ? ["literal", square] : square] as ExpressionSpecification;

const upright = {
  "icon-allow-overlap": true,
  "icon-ignore-placement": true,
  "icon-pitch-alignment": "viewport",
  "icon-rotation-alignment": "viewport",
  "icon-size": SPOT_PIN_SCALE,
} as const;

const words = {
  "text-allow-overlap": true,
  "text-ignore-placement": true,
  "text-pitch-alignment": "viewport",
  "text-rotation-alignment": "viewport",
  "text-anchor": "center",
  "text-font": FONT,
  "text-field": byPin(["get", "pinText"], ["get", "count"]),
  "text-size": byPin(["get", "pinTextSize"], ["get", "countSize"]),
  "text-offset": byPin(["get", "pinTextOffset"], ["get", "countOffset"]),
} as const;

const inLayer = (layer: string, ...extra: FilterSpecification[]) =>
  ["all", ["==", ["get", "copyLayer"], layer], ...extra] as FilterSpecification;
// As the real pins: one too deep for its own layers has no picture in the
// data (pinDepth.ts) and shows only its letter.
const PICTURED = [isPin, ["has", "pinPicture"]] as FilterSpecification[];

const paintOf = (motion: CopyLayerMotion, running: boolean, text: boolean) => {
  const translate = running ? motion.translate.to : motion.translate.from;
  const opacity = running ? motion.alpha.to : motion.alpha.from;
  const move = running ? { duration: motion.duration, delay: 0 } : AT_ONCE;
  const fade = running ? { duration: motion.alpha.duration, delay: motion.alpha.delay } : AT_ONCE;
  return {
    "icon-translate": translate,
    "icon-translate-anchor": "viewport" as const,
    "icon-translate-transition": move,
    "icon-opacity": opacity,
    "icon-opacity-transition": fade,
    ...(text
      ? {
          "text-translate": translate,
          "text-translate-anchor": "viewport" as const,
          "text-translate-transition": move,
          "text-opacity": opacity,
          "text-opacity-transition": fade,
          "text-color": byPin(["get", "pinTextColor"], SPOT_PIN_COLORS.onHub),
        }
      : {}),
  };
};

type CopyLayerSetProps = { layer: string; motion: CopyLayerMotion; running: boolean; showText: boolean };

// One layer's copies: a pin body or a square with its text, the pin's
// picture and its frame, as the real ones. Every set stays mounted; one no
// copy uses keeps its props and so skips React's renders.
const CopyLayerSet = React.memo(function CopyLayerSet({ layer, motion, running, showText }: CopyLayerSetProps) {
  const paint = paintOf(motion, running, false);
  const pictured = inLayer(layer, ...PICTURED);
  return (
    <>
      <Layer
        id={`spot-transit-body-${layer}`}
        type="symbol"
        filter={inLayer(layer)}
        layout={{
          ...upright,
          "icon-image": byPin(["get", "pinImage"], "spot-hub"),
          "icon-anchor": "bottom",
          "icon-offset": byPin(["get", "pinIconOffset"], [0, TIP_OFFSET]),
          ...(showText ? words : {}),
        }}
        paint={paintOf(motion, running, showText)}
      />
      <Layer
        id={`spot-transit-picture-${layer}`}
        type="symbol"
        filter={pictured}
        layout={{
          ...upright,
          "icon-image": ["get", "pinPicture"],
          "icon-size": PIN_PICTURE_SIZE,
          "icon-anchor": "center",
          "icon-offset": ["get", "pinPictureOffset"],
        }}
        paint={paint}
      />
      <Layer
        id={`spot-transit-frame-${layer}`}
        type="symbol"
        filter={pictured}
        layout={{ ...upright, "icon-image": ["get", "pinFrame"], "icon-anchor": "bottom", "icon-offset": ["get", "pinIconOffset"] }}
        paint={paint}
      />
    </>
  );
});

type GroupTransitLayersProps = {
  transit: GroupTransit | null;
  // A tap on a copy acts on the marker it stands for, as the real one would.
  onPress: NonNullable<React.ComponentProps<typeof GeoJSONSource>["onPress"]>;
  showText: boolean;
};

// The copies of the markers that split, merge or fade at a level switch
// (groupTransit.ts), over the real markers.
export const GroupTransitLayers = React.memo(function GroupTransitLayers({ transit, onPress, showText }: GroupTransitLayersProps) {
  const [running, setRunning] = useState<GroupTransit | null>(null);
  const [built, setBuilt] = useState(0);
  if (transit && built < COPY_LAYERS.length) setBuilt(COPY_LAYERS.length);
  useEffect(() => {
    if (built >= COPY_LAYERS.length) return;
    const timer = setTimeout(() => startTransition(() => setBuilt((count) => count + COPIES_STEP)), built ? COPIES_STEP_MS : COPIES_AFTER_MS);
    return () => clearTimeout(timer);
  }, [built]);
  useEffect(() => {
    if (!transit) return;
    const timer = setTimeout(() => setRunning(transit), TRANSIT_START_MS);
    return () => clearTimeout(timer);
  }, [transit]);
  const json = useMemo(() => (transit ? JSON.stringify(transit.data) : EMPTY), [transit]);
  const motions = useMemo(() => new Map(transit?.layers.map((motion) => [motion.layer, motion])), [transit]);
  const sent = !!transit && running === transit;
  return (
    <GeoJSONSource id="spot-transit" data={json} hitbox={SPOT_HITBOX} onPress={onPress}>
      {COPY_LAYERS.slice(0, built).map((layer) => {
        const motion = motions.get(layer);
        return (
          <CopyLayerSet
            key={layer}
            layer={layer}
            motion={motion ?? IDLE}
            running={sent && !!motion}
            showText={showText}
          />
        );
      })}
    </GeoJSONSource>
  );
});
