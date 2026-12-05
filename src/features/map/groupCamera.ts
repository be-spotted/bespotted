import { GROUP_ZOOM_MAX } from "./groupTap";
import { groupOpenZoom, type MapLevel } from "./mapLevels";
import type { LayoutGroup, SpotLayout } from "./spotLayout";

type LocatedSpot = { id: string; latitude: number; longitude: number };

export type ViewSize = { width: number; height: number };
export type CameraTarget = { center: [number, number]; zoom: number };

// The same numbers the web map uses (webapp spotGroupCamera.ts).
export const GROUP_OPEN_PADDING = 96;
export const GROUP_OPEN_MAX_ZOOM = 17.5;
export const GROUP_OPEN_MS = 450;
const TILE_SIZE = 512;

const mercatorY = (latitude: number) => {
  const sin = Math.sin((latitude * Math.PI) / 180);
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
};
const latitudeOf = (y: number) => (360 / Math.PI) * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - 90;

// The camera that fits these posts in the view with the padding around them,
// as maplibre's cameraForBounds does.
export function fitPoints(points: readonly LocatedSpot[], size: ViewSize, padding = GROUP_OPEN_PADDING): CameraTarget | null {
  if (!points.length) return null;
  let west = Infinity;
  let east = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const { longitude, latitude } of points) {
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    const y = mercatorY(latitude);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const spanX = (east - west) / 360;
  const spanY = bottom - top;
  const usableWidth = Math.max(1, size.width - 2 * padding);
  const usableHeight = Math.max(1, size.height - 2 * padding);
  const fitX = spanX > 0 ? Math.log2(usableWidth / (spanX * TILE_SIZE)) : Infinity;
  const fitY = spanY > 0 ? Math.log2(usableHeight / (spanY * TILE_SIZE)) : Infinity;
  return { center: [(west + east) / 2, latitudeOf((top + bottom) / 2)], zoom: Math.min(fitX, fitY) };
}

const membersOf = <T extends LocatedSpot>(group: LayoutGroup<T>) => group.spots.map((spot) => spot.id).join(",");

// Opening a named group fits its posts, and lands at least in the first deeper
// level where it splits, so it has opened up when the map stops.
export function openGroupCamera<T extends LocatedSpot>(
  group: LayoutGroup<T>,
  level: MapLevel,
  layouts: { get(level: MapLevel): SpotLayout<T> | undefined },
  size: ViewSize,
): CameraTarget {
  const members = membersOf(group);
  const floor = groupOpenZoom(level, (deeper) =>
    !!layouts.get(deeper)?.groups.some((other) => other.id === group.id && membersOf(other) === members),
  );
  const fit = fitPoints(group.spots, size);
  return {
    center: fit?.center ?? [group.longitude, group.latitude],
    zoom: Math.max(floor, Math.min(fit?.zoom ?? floor, GROUP_OPEN_MAX_ZOOM)),
  };
}

// A square without a name zooms in so it splits, fitting its posts but never
// past the start of the spots level.
export function zoomIntoGroupCamera<T extends LocatedSpot>(
  group: LayoutGroup<T>,
  minZoom: number,
  currentZoom: number,
  size: ViewSize,
): CameraTarget {
  const fit = fitPoints(group.spots, size);
  return {
    center: fit?.center ?? [group.longitude, group.latitude],
    zoom: Math.max(currentZoom, minZoom, Math.min(fit?.zoom ?? minZoom, GROUP_ZOOM_MAX)),
  };
}

// A city's square flies into the city, where it splits into its areas.
export const cityCamera = (city: { latitude: number; longitude: number }, currentZoom: number): CameraTarget => ({
  center: [city.longitude, city.latitude],
  zoom: Math.max(currentZoom, groupOpenZoom("country")),
});
