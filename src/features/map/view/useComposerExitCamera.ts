import { useEffect, useMemo, useRef } from "react";

import { mapPlaceChoice } from "../feed/mapPlaceChoice";
import { mapView } from "./mapViewStore";

type FlyTarget = { center: [number, number]; zoom: number; duration: number };
type FlyCamera = { current: { flyTo: (target: FlyTarget) => unknown } | null };
type Padding = { top: number; right: number; bottom: number; left: number };
type MapFlyCamera = { current: { flyTo: (target: FlyTarget & { padding: Padding }) => unknown } | null };

// The remembered center is the middle of the view (viewCenter.ts), while
// MapLibre Native keeps the padding of the last move unless told otherwise.
const NO_PADDING: Padding = { top: 0, right: 0, bottom: 0, left: 0 };

export type ComposerExitCameraInput = {
  // The camera the composer flow flies with (to the new pin, above the sheet).
  camera: FlyCamera;
  // The map's own camera, for the way back.
  mapCamera: MapFlyCamera;
  composer: boolean;
  resetComposerDraft: () => void;
};

// Discarding a new post eases the map back to the camera it had before the
// composer flew in, the same move as the way in (webapp
// useComposerController.ts, docs/UI_GUIDELINES.md). It counts as a place
// chosen on purpose, so the card row keeps its card but leaves this camera
// alone. A published post keeps the camera on it.
export function useComposerExitCamera({ camera, mapCamera, composer, resetComposerDraft }: ComposerExitCameraInput) {
  const before = useRef<FlyTarget | null>(null);
  const latest = useRef({ camera, mapCamera, resetComposerDraft });
  latest.current = { camera, mapCamera, resetComposerDraft };
  useEffect(() => {
    if (!composer) before.current = null;
  }, [composer]);
  return useMemo(
    () => ({
      camera: {
        current: {
          flyTo: (target: FlyTarget) => {
            const current = mapView.getCamera();
            if (current && !before.current) before.current = { center: current.center, zoom: current.zoom, duration: target.duration };
            return latest.current.camera.current?.flyTo(target);
          },
        },
      },
      resetComposerDraft: () => {
        latest.current.resetComposerDraft();
        const back = before.current;
        before.current = null;
        if (!back) return;
        mapPlaceChoice.chose();
        latest.current.mapCamera.current?.flyTo({ ...back, padding: NO_PADDING });
      },
    }),
    [],
  );
}
