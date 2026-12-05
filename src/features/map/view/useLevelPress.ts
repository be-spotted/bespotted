import type { CameraRef } from "@maplibre/maplibre-react-native";
import { useCallback, useRef, type RefObject } from "react";

import type { SpotWithMetrics } from "../../../app/types";
import type { ViewSize } from "../groupCamera";
import type { MapLevel } from "../mapLevels";
import type { LevelLayouts } from "./levelFeatures";
import { groupPressAction, levelPressAction, type LevelPressAction, type MapCity, type MapGroup } from "./levelPress";

export type { MapCity, MapGroup } from "./levelPress";

export type LevelPressInput = {
  camera: RefObject<CameraRef | null>;
  layouts: LevelLayouts;
  level: MapLevel;
  size: ViewSize | null;
  zoom: () => number;
  openSpot: (spot: SpotWithMetrics) => void;
  // The tap came near the pin, not on it.
  selectSpot: (spot: SpotWithMetrics) => void;
  // A named place lists its posts (the shell's group panel); the map fits them.
  openGroup?: (group: MapGroup) => void;
  // A city's square at the country level, before the map flies into it.
  openCity?: (city: MapCity) => void;
  // The camera moves for the person. The feed follows it like a gesture when
  // the tap zooms in or flies to a city, but not when a place's list opens:
  // the list is what the person asked for (the web sets
  // feedFollowsNextMoveRef only for those two).
  onCameraMoveByTap: (feedFollows: boolean) => void;
};

type PressedFeature = { properties?: Record<string, unknown> | null };

const viewOf = ({ layouts, level, size, zoom }: LevelPressInput) => (size ? { layouts, level, size, zoom: zoom() } : null);

// Taps on the map's pins, squares and place names (levelPress.ts).
export function useLevelPress(input: LevelPressInput) {
  const latest = useRef(input);
  latest.current = input;

  const run = useCallback((action: LevelPressAction | null, near = false) => {
    if (!action) return false;
    const { camera, onCameraMoveByTap, openSpot, selectSpot, openGroup, openCity } = latest.current;
    if (action.kind === "spot") {
      (near ? selectSpot : openSpot)(action.spot);
      return true;
    }
    if (action.kind === "group") openGroup?.(action.group);
    if (action.kind === "city") openCity?.(action.city);
    const { target, duration, easing } = action.move;
    onCameraMoveByTap(action.kind !== "group");
    camera.current?.easeTo({ center: target.center, zoom: target.zoom, duration, easing });
    return true;
  }, []);

  const pressGroup = useCallback(
    (group: MapGroup) => {
      const current = viewOf(latest.current);
      if (current) run(groupPressAction(group, current));
    },
    [run],
  );

  // True when the feature was one of the map's markers and the tap is handled.
  const pressFeature = useCallback(
    (feature: PressedFeature | undefined, near = false) => {
      const current = viewOf(latest.current);
      return !!feature && !!current && run(levelPressAction(feature, current), near);
    },
    [run],
  );

  return { pressFeature, pressGroup };
}
