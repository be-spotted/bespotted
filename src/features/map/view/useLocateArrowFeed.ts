import { useCallback, useEffect, useRef } from "react";

import { isDotVisible, locateArrowAngle, visibleMapMiddle } from "../location/locateArrow";
import { locateArrow } from "../location/locateArrowStore";
import { coordinateAtScreenPoint, screenPointOf, type MapCamera, type MapSize } from "../spotNotePlacement";
import { RING_RADIUS } from "./UserLocationLayers";

type LocateArrowFeedInput = {
  // The sheet's height over the map's bottom edge.
  hiddenBottom: number;
  initialCamera: MapCamera;
  position: [number, number] | null;
  size: MapSize | null;
};

// Points the locate button at the person's dot while the map hides it: off the
// map or under the cards (webapp useLocateArrow.ts). Takes every camera frame
// from the map's region events and costs no render.
export function useLocateArrowFeed({ hiddenBottom, initialCamera, position, size }: LocateArrowFeedInput) {
  const camera = useRef(initialCamera);
  const latest = useRef({ hiddenBottom, position, size });
  latest.current = { hiddenBottom, position, size };
  const update = useCallback(() => {
    const { hiddenBottom: bottom, position: dot, size: mapSize } = latest.current;
    const now = camera.current;
    if (!dot || !mapSize) return locateArrow.set(null);
    const view = { ...mapSize, top: 0, right: 0, bottom, left: 0 };
    if (isDotVisible(screenPointOf(dot, now, mapSize), view, RING_RADIUS)) return locateArrow.set(null);
    locateArrow.set(locateArrowAngle(coordinateAtScreenPoint(visibleMapMiddle(view), now, mapSize), dot, now.bearing));
  }, []);
  useEffect(update, [hiddenBottom, position, size, update]);
  useEffect(() => () => locateArrow.set(null), []);
  return useCallback(
    (next: MapCamera) => {
      camera.current = next;
      update();
    },
    [update],
  );
}
