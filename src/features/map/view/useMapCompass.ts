import type { CameraRef } from "@maplibre/maplibre-react-native";
import { useCallback, useRef, type RefObject } from "react";
import { useSharedValue } from "react-native-reanimated";

import { useMotion } from "../../../ui/motion/motion";
import { mapView } from "./mapViewStore";

// maplibre-gl's own easeTo length.
const NORTH_MS = 500;

// The map's bearing for the compass, written only when the map turns, so a pan
// or a zoom costs one comparison per frame.
export function useMapCompass(camera: RefObject<CameraRef | null>, startBearing: number, onMoveByTap: () => void) {
  const { reduced } = useMotion();
  const bearing = useSharedValue(startBearing);
  const last = useRef(startBearing);
  const noteBearing = useCallback(
    (next: number) => {
      if (next === last.current) return;
      last.current = next;
      bearing.value = next;
    },
    [bearing],
  );
  const resetNorth = useCallback(() => {
    if (last.current === 0) return;
    onMoveByTap();
    // The person turns the map, so the feed follows it (webapp userMove.ts).
    mapView.followNextMove();
    void camera.current?.setStop({ bearing: 0, duration: reduced ? 0 : NORTH_MS, easing: reduced ? undefined : "ease" }).catch(() => undefined);
  }, [camera, onMoveByTap, reduced]);
  return { bearing, noteBearing, resetNorth };
}
