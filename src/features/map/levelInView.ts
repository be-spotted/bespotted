import { MAP_LEVELS, type MapLevel } from "./mapLevels";
import type { SpotLayout } from "./spotLayout";

type LocatedSpot = { id: string; latitude: number; longitude: number };

// The part of the map on screen, in degrees.
export type ViewBox = { west: number; south: number; east: number; north: number };

const inBox = (point: { latitude: number; longitude: number }, box: ViewBox) =>
  point.longitude >= box.west && point.longitude <= box.east && point.latitude >= box.south && point.latitude <= box.north;

// A square, a hub or a pin of this layout sits on screen. A city square counts
// only with posts behind it.
export const marksInView = <T extends LocatedSpot>(layout: SpotLayout<T> | undefined, box: ViewBox) =>
  !!layout &&
  (layout.groups.some((group) => (group.total ?? group.spots.length) > 0 && inBox(group, box)) ||
    layout.pins.some((spot) => inBox(spot, box)));

// Posts are known to be on screen: loaded ones, or the counts of a city whose
// square is on screen while its posts are still on their way.
export const postsInView = <T extends LocatedSpot>(spots: readonly T[], country: SpotLayout<T> | undefined, box: ViewBox) =>
  spots.some((spot) => inBox(spot, box)) || marksInView(country, box);

const order = (level: MapLevel) => MAP_LEVELS.findIndex((band) => band.level === level);

// The level the map shows. Normally the one of the zoom (`nominal`). The map
// is never empty where posts are known: when the zoom's level has nothing on
// screen there, the level shown so far stays while it still has marks (a
// city's square stays until the city's posts are in), else the nearest deeper
// level with marks shows (a square whose posts are on screen but whose anchor
// is not).
export function shownLevel(
  nominal: MapLevel,
  previous: MapLevel | null,
  postsKnown: boolean,
  hasMarks: (level: MapLevel) => boolean,
): MapLevel {
  if (!postsKnown || hasMarks(nominal)) return nominal;
  if (previous && previous !== nominal && hasMarks(previous)) return previous;
  const start = order(nominal);
  for (let step = 1; step < MAP_LEVELS.length; step += 1) {
    for (const index of [start + step, start - step]) {
      const band = MAP_LEVELS[index];
      if (band && band.level !== "country" && hasMarks(band.level)) return band.level;
    }
  }
  return nominal;
}
