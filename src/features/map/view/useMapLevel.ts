import { useCallback, useEffect, useRef, useState } from "react";

import { marksInView, postsInView, shownLevel, type ViewBox } from "../levelInView";
import { levelForZoom, type MapLevel } from "../mapLevels";
import type { LevelLayouts } from "./levelFeatures";

// The map has no event for new data drawn, so a level held for posts on their
// way is checked again this long after they land.
const DATA_DRAWN_MS = 300;

export type CameraView = { zoom: number; box: ViewBox };

const pickLevel = (layouts: LevelLayouts, view: CameraView, nominal: MapLevel, previous: MapLevel | null) => {
  const known = postsInView(layouts.posts, layouts.get("country"), view.box);
  return shownLevel(nominal, previous, known, (level) => marksInView(layouts.get(level), view.box));
};

// The level follows the zoom during the gesture, with the hysteresis of
// levelForZoom, and never leaves the map empty where posts are known
// (shownLevel). Camera frames only touch refs; React renders once per switch.
export function useMapLevel(layouts: LevelLayouts, startZoom: number) {
  const [level, setLevel] = useState<MapLevel>(() => levelForZoom(startZoom, null));
  const state = useRef({ nominal: level, level, view: null as CameraView | null });
  const layoutsRef = useRef(layouts);
  layoutsRef.current = layouts;

  const update = useCallback((view: CameraView | null) => {
    const current = state.current;
    if (view) current.view = view;
    if (!current.view) return;
    const nominal = levelForZoom(current.view.zoom, current.nominal);
    const next = pickLevel(layoutsRef.current, current.view, nominal, current.level);
    current.nominal = nominal;
    if (next === current.level) return;
    current.level = next;
    setLevel(next);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => update(null), DATA_DRAWN_MS);
    return () => clearTimeout(timer);
  }, [layouts, update]);

  return { level, levelRef: state, onCamera: update };
}

export const viewBoxOf = ([west, south, east, north]: [number, number, number, number]): ViewBox => ({
  west,
  south,
  east,
  north,
});
