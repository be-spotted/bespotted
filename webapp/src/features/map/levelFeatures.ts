import type { Map as MaplibreMap, MapGeoJSONFeature } from "maplibre-gl";
import type { FeatureCollection, Point } from "geojson";

import type { SpotWithMetrics } from "@shared/app/types";
import type { MapLevel } from "@shared/features/map/mapLevels";
import type { SpotLayout } from "@shared/features/map/spotLayout";

import { pinOffsetOf, SPOT_SOURCE_ID } from "./mapLayers";
import type { PinSpread } from "@shared/features/map/pinSpread";
import { hubImageId, pinLookOf, spotPinImageId } from "./spotPinImages";

export type SpotFeatures = FeatureCollection<Point> & { pinOffsets: [number, number][] };

export type LevelLayout = { layout: SpotLayout<SpotWithMetrics>; spread: PinSpread };

// Feature ids stay the same for the same level and post or group across data
// changes, so the level state set on them holds for tiles still showing the
// previous data.
const featureIds = new Map<string, number>();
const featureIdOf = (key: string) => {
  let id = featureIds.get(key);
  if (id === undefined) {
    id = featureIds.size;
    featureIds.set(key, id);
  }
  return id;
};

export const spotFeatureId = (level: MapLevel, key: string) => featureIdOf(`${level}|${key}`);

// Every level's pins and squares (a place group is a marker with its name,
// see usePlaceHubs), so switching levels needs no new data.
export const spotFeatureCollection = (levels: LevelLayout[], now = Date.now()): SpotFeatures => {
  // The map turns array properties into strings, so each pin keeps the index of its offset.
  const pinOffsets: [number, number][] = [];
  const slots = new Map<string, number>();
  const slotOf = (offset: [number, number]) => {
    const key = offset.join(",");
    let slot = slots.get(key);
    if (slot === undefined) {
      slot = pinOffsets.push(offset) - 1;
      slots.set(key, slot);
    }
    return slot;
  };
  const features = levels.flatMap(({ layout, spread }) => {
    const { level } = layout;
    const pins = layout.pins.map((spot) => ({
      type: "Feature" as const,
      id: featureIdOf(`${level}|${spot.id}`),
      properties: {
        level,
        kind: "pin",
        spotId: spot.id,
        pinImage: spotPinImageId(pinLookOf(spot, now)),
        isMeetup: !!spot.isMeetup,
        pinSlot: slotOf(pinOffsetOf(spread.get(spot.id))),
      },
      geometry: { type: "Point" as const, coordinates: [spot.longitude, spot.latitude] },
    }));
    const groups = layout.groups
      .filter((group) => !group.place)
      .map((group) => ({
        type: "Feature" as const,
        id: featureIdOf(`${level}|${group.id}`),
        properties: { level, kind: "group", groupId: group.id, count: group.spots.length, pinImage: hubImageId(group.spots.length) },
        geometry: { type: "Point" as const, coordinates: [group.longitude, group.latitude] },
      }));
    return [...pins, ...groups];
  });
  return { type: "FeatureCollection", pinOffsets, features };
};

// Shows the features of one level and hides the others. Feature state is
// drawn in the next frame, unlike a filter or new data, which wait for the
// worker.
// Only the states that change are written: a switch touches hundreds of
// features and each write costs the map a copy. Feature state outlives new
// data, and a new source (after a style reload) starts with none.
const shownStates = new WeakMap<object, Map<number, boolean>>();

export const showSpotLevel = (map: MaplibreMap, data: SpotFeatures, level: MapLevel) => {
  const source = map.getSource(SPOT_SOURCE_ID);
  if (!source) return;
  let states = shownStates.get(source);
  if (!states) {
    states = new Map();
    shownStates.set(source, states);
  }
  for (const feature of data.features) {
    if (typeof feature.id !== "number") continue;
    const off = feature.properties?.level !== level;
    if (states.get(feature.id) === off) continue;
    states.set(feature.id, off);
    map.setFeatureState({ source: SPOT_SOURCE_ID, id: feature.id }, { off });
  }
};

// Rendered features of the level on screen; the hidden levels are still in the layers.
export const shownFeatures = (features: MapGeoJSONFeature[]) => features.filter((feature) => !feature.state?.off);
