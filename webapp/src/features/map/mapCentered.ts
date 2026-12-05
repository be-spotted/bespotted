import type { Map as MaplibreMap } from "maplibre-gl";

const CENTERED_TOLERANCE_PX = 24;
// Below street level 24px covers whole districts, so "centered" means nothing.
const CENTERED_MIN_ZOOM = 12;

export const isCenteredOn = (map: MaplibreMap, position: [number, number] | null) => {
  if (!position || map.getZoom() < CENTERED_MIN_ZOOM) return false;
  const target = map.project(position);
  const center = map.project(map.getCenter());
  return Math.hypot(target.x - center.x, target.y - center.y) <= CENTERED_TOLERANCE_PX;
};
