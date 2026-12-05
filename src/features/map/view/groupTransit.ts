import type { Feature, FeatureCollection, Point } from "geojson";

import {
  MAX_MOVING_MARKERS,
  planGroupTransition,
  transitionMarkersOf,
  type MarkerAnchor,
  type MarkerMotion,
} from "../groupTransitionPlan";
import type { MapLevel } from "../mapLevels";
import type { SpotLayout } from "../spotLayout";
import { screenPointOf, type MapCamera, type MapSize } from "../spotNotePlacement";

// A moving copy gets a layer of its own, as a layer translates all its icons
// alike. The plan cross-fades in place when more than this many move.
export const COPY_SLOTS = MAX_MOVING_MARKERS;
// Copies that only fade in or out where they stand share one layer each.
export const FADE_IN_LAYER = "in";
export const FADE_OUT_LAYER = "out";
export const COPY_LAYERS = [...Array.from({ length: COPY_SLOTS }, (_, slot) => `slot-${slot}`), FADE_IN_LAYER, FADE_OUT_LAYER];

// How far past the view's edges a motion still counts as seen, as a share of
// the view (webapp useGroupTransitions.ts SIGHT_MARGIN).
const SIGHT_MARGIN = 0.5;
// A merging child stays in full until it nears its parent, a splitting one
// shows within the first half (webapp groupTransitions.ts weightOf).
const MERGE_FADE_FROM = 0.6;
const SPLIT_FADE_SHARE = 0.5;

type Vector = [number, number];

// One layer of copies: where its icons start and end, in screen pixels from
// their points, and how they fade, in ms.
export type CopyLayerMotion = {
  layer: string;
  duration: number;
  translate: { from: Vector; to: Vector };
  alpha: { from: number; to: number; delay: number; duration: number };
};

export type GroupTransit = {
  duration: number;
  // The copies, each the real feature with the layer that draws it.
  data: FeatureCollection<Point>;
  layers: CopyLayerMotion[];
  // The real markers the copies stand for, hidden until the copies land.
  hiddenSpotIds: string[];
  hiddenGroupIds: string[];
};

type LocatedSpot = { id: string; latitude: number; longitude: number };

export type TransitSide<T extends LocatedSpot> = {
  level: MapLevel;
  layout: SpotLayout<T>;
  spread: ReadonlyMap<string, readonly [number, number]> | undefined;
};

export type GroupTransitInput<T extends LocatedSpot> = {
  before: TransitSide<T>;
  after: TransitSide<T>;
  // Every level's features, by `${level}|${key}` (levelFeatures.ts).
  features: ReadonlyMap<string, Feature<Point>>;
  camera: MapCamera;
  size: MapSize;
  // Posts shown by a view over the map (a note, the open pin): no copy.
  overlaid: ReadonlySet<string>;
  // The share the real markers show at (placing a post).
  opacity: number;
  durations: { move: number; fade: number };
};

const NO_OFFSET: readonly [number, number] = [0, 0];

const markersOf = <T extends LocatedSpot>({ layout, spread }: TransitSide<T>) =>
  transitionMarkersOf(layout, (spotId) => spread?.get(spotId) ?? NO_OFFSET);

const sameAnchor = (a: MarkerAnchor, b: MarkerAnchor) =>
  a.latitude === b.latitude && a.longitude === b.longitude && a.offset[0] === b.offset[0] && a.offset[1] === b.offset[1];

const inSight = (camera: MapCamera, size: MapSize) => ({ latitude, longitude }: MarkerAnchor) => {
  const { x, y } = screenPointOf([longitude, latitude], camera, size);
  return (
    x >= -size.width * SIGHT_MARGIN &&
    x <= size.width * (1 + SIGHT_MARGIN) &&
    y >= -size.height * SIGHT_MARGIN &&
    y <= size.height * (1 + SIGHT_MARGIN)
  );
};

const round = (value: number) => Math.round(value * 10) / 10;

export const featureIndexOf = (data: FeatureCollection<Point>) => {
  const index = new Map<string, Feature<Point>>();
  for (const feature of data.features) if (feature.id !== undefined) index.set(String(feature.id), feature);
  return index;
};

// The copies that carry the map from one level's markers to the next. Each
// copy sits on its end point; a moving one starts translated back to where
// its marker was, and the map eases the translation and the fade itself, so
// no frame needs the app. Null when nothing in sight changes.
export function groupTransitOf<T extends LocatedSpot>(input: GroupTransitInput<T>): GroupTransit | null {
  const { before, after, features, camera, size, overlaid, opacity, durations } = input;
  const beforeMarkers = markersOf(before);
  if (!beforeMarkers.length) return null;
  const plan = planGroupTransition(beforeMarkers, markersOf(after), inSight(camera, size));
  if (plan.mode === "none") return null;
  const duration = plan.mode === "fade" ? durations.fade : durations.move;
  const screen = (anchor: MarkerAnchor) => screenPointOf([anchor.longitude, anchor.latitude], camera, size);

  const copies: Feature<Point>[] = [];
  const layers: CopyLayerMotion[] = [];
  const hiddenSpotIds: string[] = [];
  const hiddenGroupIds: string[] = [];
  const fades = new Set<string>();

  const add = (motion: MarkerMotion, layer: string, geometry: MarkerAnchor) => {
    const side = motion.side === "before" ? before : after;
    const { marker } = motion;
    if (marker.shape === "pin" && overlaid.has(marker.key)) return false;
    const real = features.get(`${side.level}|${marker.key}`);
    if (!real) return false;
    copies.push({
      type: "Feature",
      id: `copy|${motion.side}|${real.id}`,
      properties: { ...real.properties, copyLayer: layer },
      geometry: { type: "Point", coordinates: [geometry.longitude, geometry.latitude] },
    });
    if (motion.side === "after") (marker.shape === "pin" ? hiddenSpotIds : hiddenGroupIds).push(marker.key);
    return true;
  };

  const fade = (motion: MarkerMotion, shown: boolean) => {
    const layer = shown ? FADE_IN_LAYER : FADE_OUT_LAYER;
    if (!add(motion, layer, motion.marker)) return;
    if (fades.has(layer)) return;
    fades.add(layer);
    layers.push({
      layer,
      duration,
      translate: { from: [0, 0], to: [0, 0] },
      alpha: { from: shown ? 0 : opacity, to: shown ? opacity : 0, delay: 0, duration },
    });
  };

  let slot = 0;
  for (const motion of plan.motions) {
    const moving = !sameAnchor(motion.from, motion.to);
    if (!moving) {
      if (motion.kind === "move") continue;
      fade(motion, motion.kind !== "merge" && motion.kind !== "disappear");
      continue;
    }
    if (slot >= COPY_SLOTS) break;
    const layer = `slot-${slot}`;
    if (!add(motion, layer, motion.to)) continue;
    slot += 1;
    const from = screen(motion.from);
    const to = screen(motion.to);
    const [bakedX, bakedY] = motion.marker.offset;
    const alpha =
      motion.kind === "split"
        ? { from: 0, to: opacity, delay: 0, duration: duration * SPLIT_FADE_SHARE }
        : motion.kind === "merge"
          ? { from: opacity, to: 0, delay: duration * MERGE_FADE_FROM, duration: duration * (1 - MERGE_FADE_FROM) }
          : { from: opacity, to: opacity, delay: 0, duration };
    layers.push({
      layer,
      duration,
      translate: {
        from: [round(from.x - to.x + motion.from.offset[0] - bakedX), round(from.y - to.y + motion.from.offset[1] - bakedY)],
        to: [round(motion.to.offset[0] - bakedX), round(motion.to.offset[1] - bakedY)],
      },
      alpha,
    });
  }

  if (!copies.length) return null;
  return { duration, data: { type: "FeatureCollection", features: copies }, layers, hiddenSpotIds, hiddenGroupIds };
}
