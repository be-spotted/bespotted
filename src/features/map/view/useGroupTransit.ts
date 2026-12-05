import type { FeatureCollection, Point } from "geojson";
import { useEffect, useMemo, useState, type RefObject } from "react";
import { useReducedMotion } from "react-native-reanimated";

import type { SpotWithMetrics } from "../../../app/types";
import { duration } from "../../../ui/tokens/webTokens";
import type { MapLevel } from "../mapLevels";
import type { MapCamera, MapSize } from "../spotNotePlacement";
import { featureIndexOf, groupTransitOf, type GroupTransit } from "./groupTransit";
import { TRANSIT_START_MS } from "./GroupTransitLayers";
import type { LevelLayouts } from "./levelFeatures";

// The real markers come back while the copies still cover them, as a filter
// change takes the map a few frames: the copies go after that.
const LAND_MS = 160;
const DURATIONS = { move: duration.base, fade: duration.fast };
const PLACING_OPACITY = 0.7;
const NONE: string[] = [];

type GroupTransitInput = {
  level: MapLevel;
  layouts: LevelLayouts;
  data: FeatureCollection<Point>;
  // The camera of the last frame, which made the level switch.
  camera: RefObject<MapCamera | null>;
  size: MapSize | null;
  overlaid: readonly string[];
  placing: boolean;
  // An open pin dims the other pins; a level switch then swaps at once.
  dimmed: boolean;
};

type Shown = { level: MapLevel; transit: GroupTransit | null; landed: boolean };

// Splits and merges of groups at a level switch, as on the web
// (webapp useGroupTransitions.ts). The copies are worked out in the render
// that switches the level, so the real markers they stand for are hidden in
// that same render; then the map runs them on its own.
export function useGroupTransit({ level, layouts, data, camera, size, overlaid, placing, dimmed }: GroupTransitInput) {
  const reduced = useReducedMotion();
  const features = useMemo(() => featureIndexOf(data), [data]);
  const [shown, setShown] = useState<Shown>({ level, transit: null, landed: true });
  let current = shown;
  if (level !== shown.level) {
    const before = layouts.get(shown.level);
    const after = layouts.get(level);
    const view = camera.current;
    const transit =
      !reduced && !dimmed && before && after && view && size
        ? groupTransitOf({
            before: { level: shown.level, layout: before, spread: layouts.spread(shown.level) },
            after: { level, layout: after, spread: layouts.spread(level) },
            features,
            camera: view,
            size,
            overlaid: new Set(overlaid),
            opacity: placing ? PLACING_OPACITY : 1,
            durations: DURATIONS,
          })
        : null;
    current = { level, transit, landed: !transit };
    setShown(current);
  }

  const { transit, landed } = current;
  useEffect(() => {
    if (!transit) return;
    const wait = landed ? LAND_MS : TRANSIT_START_MS + transit.duration;
    const timer = setTimeout(
      () => setShown((now) => (now.transit !== transit ? now : landed ? { ...now, transit: null } : { ...now, landed: true })),
      wait,
    );
    return () => clearTimeout(timer);
  }, [landed, transit]);

  return {
    transit,
    hiddenSpotIds: transit && !landed ? transit.hiddenSpotIds : NONE,
    hiddenGroupIds: transit && !landed ? transit.hiddenGroupIds : NONE,
  };
}
