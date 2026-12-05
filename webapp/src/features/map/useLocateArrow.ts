import { useCallback, useEffect } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import { isDotVisible, locateArrowAngle, visibleMapMiddle } from "@shared/features/map/location/locateArrow";
import { locateArrow } from "@shared/features/map/location/locateArrowStore";

// base.css .user-location-dot: 22px with a 4px ring.
const DOT_REACH_PX = 15;

// Points the locate button at the person's dot while the map hides it: off the
// map or under the cards (hiddenBottom). Runs on every camera frame without a
// render.
export function useLocateArrowTracking(map: MaplibreMap | null, position: [number, number] | null, hiddenBottom: number) {
  useEffect(() => {
    if (!map || !position) return locateArrow.set(null);
    const update = () => {
      const canvas = map.getCanvas();
      const view = { width: canvas.clientWidth, height: canvas.clientHeight, top: 0, right: 0, bottom: hiddenBottom, left: 0 };
      if (isDotVisible(map.project(position), view, DOT_REACH_PX)) return locateArrow.set(null);
      const middle = visibleMapMiddle(view);
      locateArrow.set(locateArrowAngle(map.unproject([middle.x, middle.y]).toArray(), position, map.getBearing()));
    };
    update();
    map.on("move", update);
    map.on("resize", update);
    return () => {
      map.off("move", update);
      map.off("resize", update);
    };
  }, [hiddenBottom, map, position]);
  useEffect(() => () => locateArrow.set(null), []);
}

// The arrow's turn reaches the button as a CSS variable, never through React.
export function useLocateArrowRef() {
  return useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    const apply = (angle: number) => button.style.setProperty("--locate-arrow-angle", `${angle}deg`);
    apply(locateArrow.getAngle());
    return locateArrow.subscribeAngle(apply);
  }, []);
}
