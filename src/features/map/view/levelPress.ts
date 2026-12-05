import type { SpotWithMetrics } from "../../../app/types";
import { cityCamera, GROUP_OPEN_MS, openGroupCamera, zoomIntoGroupCamera, type CameraTarget, type ViewSize } from "../groupCamera";
import { groupTap } from "../groupTap";
import type { MapLevel } from "../mapLevels";
import type { LayoutGroup } from "../spotLayout";
import { levelFeatureOf, type LevelLayouts } from "./levelFeatures";

export const CITY_FLY_MS = 800;

export type MapGroup = LayoutGroup<SpotWithMetrics>;
export type MapCity = { name: string; latitude: number; longitude: number };

type CameraMove = { target: CameraTarget; duration: number; easing: "ease" | "fly" };

export type LevelPressAction =
  | { kind: "spot"; spot: SpotWithMetrics }
  | { kind: "zoom"; move: CameraMove }
  | { kind: "group"; group: MapGroup; move: CameraMove }
  | { kind: "city"; city: MapCity; move: CameraMove };

type PressView = { layouts: LevelLayouts; level: MapLevel; size: ViewSize; zoom: number };

// What a tap on a square does, by the rules in src/features/map/groupTap.ts:
// one without a name zooms in until it splits, a named place opens its list
// and a city's square flies into the city.
export function groupPressAction(group: MapGroup, { layouts, level, size, zoom }: PressView): LevelPressAction | null {
  const tap = groupTap(group, level, layouts);
  if (tap.kind === "city") {
    if (!group.place) return null;
    const { name, latitude, longitude } = group.place;
    return {
      kind: "city",
      city: { name, latitude, longitude },
      move: { target: cityCamera(group.place, zoom), duration: CITY_FLY_MS, easing: "fly" },
    };
  }
  if (tap.kind === "zoom") {
    return {
      kind: "zoom",
      move: { target: zoomIntoGroupCamera(group, tap.minZoom, zoom, size), duration: GROUP_OPEN_MS, easing: "ease" },
    };
  }
  return {
    kind: "group",
    group,
    move: { target: openGroupCamera(group, level, layouts, size), duration: GROUP_OPEN_MS, easing: "ease" },
  };
}

// A marker of the level on screen: a pin opens its post, a square acts as above.
export function levelPressAction(
  feature: { properties?: Record<string, unknown> | null },
  view: PressView,
): LevelPressAction | null {
  const marker = levelFeatureOf(feature);
  if (!marker || marker.level !== view.level) return null;
  const layout = view.layouts.get(view.level);
  if (marker.kind === "pin") {
    const spot = layout?.pins.find((each) => each.id === marker.spotId);
    return spot ? { kind: "spot", spot } : null;
  }
  const group = layout?.groups.find((each) => each.id === marker.groupId);
  return group ? groupPressAction(group, view) : null;
}
