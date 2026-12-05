// The web map groups posts by level, not by the exact zoom, so groups change
// only when the map crosses into another level. Ordered from far to close.
// The inner level opens a place with places inside it, such as a campus into
// its buildings; any other place looks as it does at the hubs level. The
// country level shows one square per city, from the post counts per city.
export type MapLevel = "country" | "areas" | "districts" | "hubs" | "inner" | "spots";

// Zooms fixed per screen size: the map's own min zoom (all of Poland) and the
// zoom where one city fills the shorter side (cityMinZoom).
export type LevelScale = { minZoom: number; cityZoom: number };

// referenceZoom: where the level measures its pixel rules. "min" is the map's
// min zoom; "city" is the city zoom, but never before the level starts.
type LevelBand = { level: MapLevel; enterZoom: number; referenceZoom: number | "min" | "city" };

export const MAP_LEVELS: readonly LevelBand[] = [
  { level: "country", enterZoom: Number.NEGATIVE_INFINITY, referenceZoom: "min" },
  { level: "areas", enterZoom: 10, referenceZoom: "city" },
  { level: "districts", enterZoom: 12.5, referenceZoom: 13 },
  { level: "hubs", enterZoom: 14, referenceZoom: 14 },
  { level: "inner", enterZoom: 15, referenceZoom: 15 },
  { level: "spots", enterZoom: 16, referenceZoom: 16 },
];

// A deeper level is entered at its start and left only this far below it, so
// a zoom resting on a boundary does not flip the groups back and forth.
export const LEVEL_HYSTERESIS = 0.3;
// Opening a group lands this far past the next level's start.
export const LEVEL_OPEN_MARGIN = 0.2;

// A flight the app makes (a feed switch flies out and back) regroups the pins
// once where it lands, not at each level it passes: every regroup rewrites
// about 30 map layers. The person's own pinch still regroups as it goes.
// false brings back the regroup at each level.
export const REGROUP_ON_LANDING = true;

const indexOf = (level: MapLevel) => MAP_LEVELS.findIndex((band) => band.level === level);

export const levelStartZoom = (level: MapLevel) => MAP_LEVELS[indexOf(level)].enterZoom;

export const nextLevel = (level: MapLevel): MapLevel | null => MAP_LEVELS[indexOf(level) + 1]?.level ?? null;

export const levelReferenceZoom = (level: MapLevel, { minZoom, cityZoom }: LevelScale) => {
  const { enterZoom, referenceZoom } = MAP_LEVELS[indexOf(level)];
  if (referenceZoom === "min") return minZoom;
  if (referenceZoom === "city") return Math.max(enterZoom, cityZoom);
  return referenceZoom;
};

// The zoom a click on a group of this level lands at, at least: the first
// deeper level where the group does not stand as it is, such as a place
// without places inside it, which the inner level leaves alone.
export const groupOpenZoom = (level: MapLevel, standsIn: (deeper: MapLevel) => boolean = () => false) => {
  let next = nextLevel(level);
  while (next && nextLevel(next) && standsIn(next)) next = nextLevel(next);
  return next ? levelStartZoom(next) + LEVEL_OPEN_MARGIN : levelStartZoom(level);
};

export function levelForZoom(zoom: number, previous: MapLevel | null): MapLevel {
  let entered = 0;
  MAP_LEVELS.forEach((band, index) => {
    if (zoom >= band.enterZoom) entered = index;
  });
  if (previous === null) return MAP_LEVELS[entered].level;
  let index = indexOf(previous);
  if (entered >= index) return MAP_LEVELS[entered].level;
  while (index > entered && zoom < MAP_LEVELS[index].enterZoom - LEVEL_HYSTERESIS) index -= 1;
  return MAP_LEVELS[index].level;
}
