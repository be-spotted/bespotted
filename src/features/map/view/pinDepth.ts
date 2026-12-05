import type { Feature, FeatureCollection, Point } from "geojson";
import { useMemo, useRef } from "react";

import type { MapLevel } from "../mapLevels";
import { SPOT_PIN } from "../spotPin";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";
import { screenPointOf, type MapCamera, type MapSize } from "../spotNotePlacement";
import type { LevelSpread } from "./levelFeatures";

type PinSpot = { id: string; latitude: number; longitude: number };

// Two pins closer than one disk across on screen overlap.
const OVERLAP_PX = 2 * SPOT_PIN.DISK * SPOT_PIN_SCALE;
// How many stacks of pin layers the map draws (SpotMarkerLayers).
export const PIN_DEPTHS = 3;

export type PinDepth = {
  // Pins behind others, by depth from 1 (just behind the front) up.
  behind: string[][];
  // Pins deeper than the map has layers for: they show their letter, which
  // the pins in front cover, never a frame over another pin's picture.
  letters: string[];
};

export const NO_DEPTH: PinDepth = { behind: Array.from({ length: PIN_DEPTHS - 1 }, () => []), letters: [] };
const EMPTY_DATA: FeatureCollection<Point> = { type: "FeatureCollection", features: [] };

// A pin's picture, frame and badge are their own map layers, drawn over every
// pin of the same layers, so a pin behind another would show its picture over
// the front pin. Overlapping pins go to separate stacks of layers instead,
// the one behind in a deeper stack. The map draws the lower pin in front
// (viewport order). Measured once the map rests.
export function pinDepths(
  pins: readonly PinSpot[],
  spread: ReadonlyMap<string, [number, number]> | undefined,
  hidden: ReadonlySet<string>,
  camera: MapCamera,
  size: MapSize,
): PinDepth {
  const placed = pins
    .filter((spot) => !hidden.has(spot.id))
    .map((spot) => {
      const { x, y } = screenPointOf([spot.longitude, spot.latitude], camera, size);
      const [dx, dy] = spread?.get(spot.id) ?? [0, 0];
      return { id: spot.id, x: x + dx, y: y + dy, depth: 0 };
    })
    .filter(({ x, y }) => x > -OVERLAP_PX && y > -OVERLAP_PX && x < size.width + OVERLAP_PX && y < size.height + OVERLAP_PX)
    .sort((a, b) => b.y - a.y);
  const depth: PinDepth = { behind: Array.from({ length: PIN_DEPTHS - 1 }, () => []), letters: [] };
  placed.forEach((pin, index) => {
    for (let front = index - 1; front >= 0; front -= 1) {
      const other = placed[front];
      if (other.y - pin.y >= OVERLAP_PX) break;
      if (Math.hypot(other.x - pin.x, other.y - pin.y) < OVERLAP_PX) pin.depth = Math.max(pin.depth, other.depth + 1);
    }
    if (!pin.depth) return;
    depth.behind[Math.min(pin.depth, PIN_DEPTHS - 1) - 1].push(pin.id);
    if (pin.depth >= PIN_DEPTHS) depth.letters.push(pin.id);
  });
  return depth;
}

const keyOf = (depth: PinDepth) => `${depth.behind.map((ids) => ids.join(",")).join("|")}#${depth.letters.join(",")}`;

type DepthLevel = { level: MapLevel; layout: { pins: readonly PinSpot[] }; spread: LevelSpread; features: Feature<Point>[] };

// A pin behind others carries its stack, and one too deep for the stacks
// loses its picture, so it shows its letter. The layers' filters read the
// stack and never change with the overlaps.
const stackedFeatures = (features: Feature<Point>[], depth: PinDepth): Feature<Point>[] => {
  const stackOf = new Map<string, number>();
  depth.behind.forEach((ids, index) => ids.forEach((id) => stackOf.set(id, index + 1)));
  if (!stackOf.size) return features;
  const letters = new Set(depth.letters);
  return features.map((feature) => {
    const spotId = feature.properties?.kind === "pin" ? String(feature.properties.spotId) : "";
    const stack = stackOf.get(spotId);
    if (!stack) return feature;
    const { pinPicture: _picture, pinFrame: _frame, pinPictureOffset: _offset, ...letter } = feature.properties ?? {};
    return { ...feature, properties: { ...(letters.has(spotId) ? letter : feature.properties), pinStack: stack } };
  });
};

// The stacks of every level the map holds, measured where the map rests, so
// a switch to a level already held keeps its data. The data changes only when
// the overlaps or the levels do.
export function useStackedSource(
  source: readonly DepthLevel[],
  hidden: readonly string[],
  camera: MapCamera | null,
  size: MapSize | null,
) {
  const last = useRef({ keys: new Map<MapLevel, string>(), depths: new Map<MapLevel, PinDepth>(), source, data: EMPTY_DATA });
  return useMemo(() => {
    const before = last.current;
    const hiddenSet = new Set(hidden);
    const keys = new Map<MapLevel, string>();
    const depths = new Map<MapLevel, PinDepth>();
    let same = before.source === source;
    for (const { level, layout, spread } of source) {
      const next = camera && size ? pinDepths(layout.pins, spread, hiddenSet, camera, size) : NO_DEPTH;
      const key = keyOf(next);
      keys.set(level, key);
      const kept = before.keys.get(level) === key ? before.depths.get(level) : undefined;
      depths.set(level, kept ?? next);
      if (!kept) same = false;
    }
    if (same && keys.size === before.keys.size) return before;
    const data: FeatureCollection<Point> = {
      type: "FeatureCollection",
      features: source.flatMap(({ level, features }) => stackedFeatures(features, depths.get(level) ?? NO_DEPTH)),
    };
    last.current = { keys, depths, source, data };
    return last.current;
  }, [camera, hidden, size, source]);
}
