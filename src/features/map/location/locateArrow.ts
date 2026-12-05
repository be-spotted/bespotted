import type { Coordinate } from "./locationLogic";

export type ScreenPoint = { x: number; y: number };
// The map's size and how much of each edge something covers (the cards).
export type VisibleMap = { width: number; height: number; top: number; right: number; bottom: number; left: number };

const RAD = Math.PI / 180;
const turn = (degrees: number) => ((degrees % 360) + 360) % 360;

// The initial great-circle bearing, 0 at north, clockwise.
export function bearingDegrees(from: Coordinate, to: Coordinate) {
  const lat1 = from[1] * RAD;
  const lat2 = to[1] * RAD;
  const dLon = (to[0] - from[0]) * RAD;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return turn(Math.atan2(y, x) / RAD);
}

// How far the locate arrow turns clockwise from straight up to point from the
// middle of the visible map to the person; a turned map turns it back.
export const locateArrowAngle = (from: Coordinate, to: Coordinate, mapBearing: number) => turn(bearingDegrees(from, to) - mapBearing);

// Whether any part of a dot of this radius shows on the visible map.
export const isDotVisible = (dot: ScreenPoint, view: VisibleMap, radius: number) =>
  dot.x + radius >= view.left &&
  dot.x - radius <= view.width - view.right &&
  dot.y + radius >= view.top &&
  dot.y - radius <= view.height - view.bottom;

export const visibleMapMiddle = (view: VisibleMap): ScreenPoint => ({
  x: (view.left + view.width - view.right) / 2,
  y: (view.top + view.height - view.bottom) / 2,
});
