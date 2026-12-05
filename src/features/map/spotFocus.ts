import type { CameraRef } from "@maplibre/maplibre-react-native";
import type { RefObject } from "react";

import { SPOT_RICH_MARKER_MIN_ZOOM } from "./spotLocationLayout";

// Every spot open covers the map with the detail layer, so the camera jumps
// behind it and the map is already in place when the detail closes.
export const SPOT_FOCUS_DURATION_MS = 0;

// Below the rich marker zoom a spot can hide inside a cluster, so a focused
// spot is never shown farther out than that. A closer view is kept.
export function spotFocusZoom(currentZoom: number | null | undefined) {
  return typeof currentZoom === "number" && Number.isFinite(currentZoom)
    ? Math.max(currentZoom, SPOT_RICH_MARKER_MIN_ZOOM)
    : SPOT_RICH_MARKER_MIN_ZOOM;
}

type FocusableSpot = { latitude: number; longitude: number };

// The zoom comes from a ref the map keeps current, never from a native call:
// getZoom() throws natively before the map is ready. A flight sent before the
// camera is ready is held by the native camera and applied when it is.
export function flyToSpot(
  camera: RefObject<Pick<CameraRef, "flyTo"> | null>,
  zoomRef: RefObject<number | null>,
  spot: FocusableSpot,
) {
  camera.current?.flyTo({
    center: [spot.longitude, spot.latitude],
    zoom: spotFocusZoom(zoomRef.current),
    duration: SPOT_FOCUS_DURATION_MS,
  });
}
