import type { Feature, Point } from "geojson";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { MAP_LEVELS, type MapLevel } from "../mapLevels";
import { HUB_PIN, hubCountLabel, spotPinLook } from "../spotPin";
import { SPOT_PIN_SCALE, spotPinProperties } from "../spotPinFeatures";
import type { LayoutGroup, SpotLayout } from "../spotLayout";
import { layoutCoLocatedSpots } from "../spotLocationLayout";
import { pinPictureProperties } from "./pinPictures";

// Each level's groups, made when first asked for (useLevelLayouts).
export type LevelLayouts = {
  // Every post on the map: the pins of the spots level.
  posts: readonly SpotWithMetrics[];
  get(level: MapLevel): SpotLayout<SpotWithMetrics>;
  spread(level: MapLevel): LevelSpread;
};

// A pin is one post, a group a square without a name, a hub a square with
// the name of its place or city over it (PlaceHubLabels).
export type LevelFeatureKind = "pin" | "group" | "hub";

export type LevelFeatureProperties = {
  level: MapLevel;
  kind: LevelFeatureKind;
  spotId?: string;
  groupId?: string;
};

// Pins that stand on one spot fan out, in screen pixels at the pin scale.
export type LevelSpread = ReadonlyMap<string, [number, number]>;

// The count sits in the middle of the square: the gap under it plus half its
// side above the tip. Text offsets are in ems.
// Four characters ("999+") step down once more, as on the web.
const COUNT_TEXT_SIZE = { short: 19 * SPOT_PIN_SCALE, long: 15 * SPOT_PIN_SCALE, longest: 13 * SPOT_PIN_SCALE } as const;
export const countTextSize = (label: string) =>
  label.length > 3 ? COUNT_TEXT_SIZE.longest : label.length > 2 ? COUNT_TEXT_SIZE.long : COUNT_TEXT_SIZE.short;
const SQUARE_MIDDLE = (HUB_PIN.GAP + HUB_PIN.SIZE / 2) * SPOT_PIN_SCALE;

export const spreadOfPins = (pins: SpotWithMetrics[]): LevelSpread =>
  new Map(layoutCoLocatedSpots(pins).map(({ offset, spot }) => [spot.id, offset]));

const pinProperties = (spot: SpotWithMetrics, now: number, offset: [number, number], language: AppLanguage) => {
  const look = spotPinLook(spot, now, language);
  return { ...spotPinProperties(look, offset), ...pinPictureProperties(spot, look, offset) };
};

const point = (longitude: number, latitude: number): Point => ({ type: "Point", coordinates: [longitude, latitude] });

const groupFeature = (level: MapLevel, group: LayoutGroup<SpotWithMetrics>): Feature<Point> => {
  const label = hubCountLabel(group.total ?? group.spots.length);
  const size = countTextSize(label);
  return {
    type: "Feature",
    id: `${level}|${group.id}`,
    properties: {
      level,
      kind: group.place ? "hub" : "group",
      groupId: group.id,
      count: label,
      countSize: size,
      countOffset: [0, -SQUARE_MIDDLE / size],
    },
    geometry: point(group.longitude, group.latitude),
  };
};

// One level's pins and squares. The levels go in one source, so a switch to
// a level already in it is a filter change on the layers and never new data.
export function levelFeatures(
  level: MapLevel,
  layout: SpotLayout<SpotWithMetrics>,
  spread: LevelSpread,
  language: AppLanguage,
  now = Date.now(),
): Feature<Point>[] {
  const features: Feature<Point>[] = [];
  for (const spot of layout.pins) {
    features.push({
      type: "Feature",
      id: `${level}|${spot.id}`,
      properties: {
        level,
        kind: "pin",
        spotId: spot.id,
        isMeetup: !!spot.isMeetup,
        ...pinProperties(spot, now, spread.get(spot.id) ?? [0, 0], language),
      },
      geometry: point(spot.longitude, spot.latitude),
    });
  }
  for (const group of layout.groups) features.push(groupFeature(level, group));
  return features;
}

export const levelFeatureOf = (feature: { properties?: Record<string, unknown> | null }): LevelFeatureProperties | null => {
  const properties = feature.properties;
  const kind = properties?.kind;
  const level = properties?.level;
  if ((kind !== "pin" && kind !== "group" && kind !== "hub") || typeof level !== "string") return null;
  if (!MAP_LEVELS.some((band) => band.level === level)) return null;
  return {
    level: level as MapLevel,
    kind,
    spotId: typeof properties?.spotId === "string" ? properties.spotId : undefined,
    groupId: typeof properties?.groupId === "string" ? properties.groupId : undefined,
  };
};
