import { useMemo, useRef, type RefObject } from "react";

import { centerAboveSheet, composerSheetStops } from "../../spots/composerSheetStops";
import { composerSheet } from "../slots/composerSheetHeight";
import type { MapCamera } from "../location/useMapLocation";
import { mapView } from "./mapViewStore";

type FlyTarget = { center: [number, number]; zoom: number; duration: number };
type EaseCamera = { easeTo: (target: FlyTarget) => unknown };

export type LocateCameraInput = {
  camera: RefObject<EaseCamera | null>;
  placing: boolean;
  // A new post's form docked under the map (composer open while placing).
  composerDocked: boolean;
  windowHeight: number;
  bottomUiInset: number;
};

// The camera locate moves. While a new post is placed, "Moja lokalizacja"
// puts the pin in the map above the docked form; otherwise locate goes back to
// the person's surroundings and the feed drops the map's area. The map slides
// there, as on the web: a flight would zoom out on its way.
export function useLocateCamera(input: LocateCameraInput): MapCamera {
  const latest = useRef(input);
  latest.current = input;
  return useMemo(
    () => ({
      current: {
        flyTo: (target: FlyTarget) => {
          const { camera, composerDocked, placing, windowHeight, bottomUiInset } = latest.current;
          if (!placing) mapView.requestNearby();
          if (!composerDocked) return camera.current?.easeTo(target);
          const sheet = composerSheet.height() ?? composerSheetStops(windowHeight, bottomUiInset).expanded;
          return camera.current?.easeTo({ ...target, center: centerAboveSheet(target.center, target.zoom, sheet) });
        },
      },
    }),
    [],
  );
}
