import { LEVEL_HYSTERESIS, levelStartZoom, nextLevel, type MapLevel } from "./mapLevels";
import { metersBetween } from "./placeHubs";
import type { LayoutGroup, SpotLayout } from "./spotLayout";

type LocatedSpot = { id: string; latitude: number; longitude: number };

// Posts closer than this stand on one spot: their group cannot split.
const ONE_SPOT_METERS = 15;
// A tap zooms in at most to the start of the spots level.
export const GROUP_ZOOM_MAX = levelStartZoom("spots") + LEVEL_HYSTERESIS;

export type GroupTap =
  // A city square at the country level flies into the city.
  | { kind: "city" }
  // A named hub, or posts all on one spot: the list of its posts.
  | { kind: "list" }
  // Any other square zooms in at least this far, where it splits.
  | { kind: "zoom"; minZoom: number };

const membersOf = <T extends LocatedSpot>(group: LayoutGroup<T>) => group.spots.map((spot) => spot.id).join(",");

const onOneSpot = <T extends LocatedSpot>(group: LayoutGroup<T>) => {
  const [first, ...rest] = group.spots;
  return !first || rest.every((spot) => metersBetween(first, spot) <= ONE_SPOT_METERS);
};

// What a tap or Enter on a group does. A square zooms in past the hysteresis
// of the first deeper level where its posts no longer share one square, so it
// splits with the usual animation, and never past the start of the spots
// level; only a named hub opens its panel.
export function groupTap<T extends LocatedSpot>(
  group: LayoutGroup<T>,
  level: MapLevel,
  layouts: { get(level: MapLevel): SpotLayout<T> | undefined },
): GroupTap {
  if (group.kind === "city") return { kind: "city" };
  if (group.place || onOneSpot(group)) return { kind: "list" };
  const members = membersOf(group);
  let next = nextLevel(level);
  while (next && nextLevel(next) && layouts.get(next)?.groups.some((other) => membersOf(other) === members)) {
    next = nextLevel(next);
  }
  if (!next) return { kind: "list" };
  return { kind: "zoom", minZoom: Math.min(levelStartZoom(next) + LEVEL_HYSTERESIS, GROUP_ZOOM_MAX) };
}
