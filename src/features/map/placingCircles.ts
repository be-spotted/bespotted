import { metersBetween, type PlaceHubOverride } from "./placeHubs";
import { placeTree } from "./placeTree";

// A circle counts as near the new post's pin while its edge is this close.
export const PLACING_NEAR_METERS = 300;
// More faint circles than this only clutter the map around the pin.
const MAX_PLACING_CIRCLES = 16;

type Point = { latitude: number; longitude: number };

export type PlacingCircle = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
};

const edgeMeters = (point: Point, circle: PlacingCircle) =>
  Math.max(0, metersBetween(point, circle) - circle.radiusMeters);

const holds = (circle: PlacingCircle, point: Point) => metersBetween(point, circle) <= circle.radiusMeters;

// The places an admin added that a new post at this point could go to: every
// circle around the point, the circles inside those (the other buildings of
// the campus the pin is on) and every circle whose edge is near. The place the
// post goes to is left out, the map draws it on its own. Nearest edge first.
export function placingCircles(
  point: Point,
  overrides: readonly PlaceHubOverride[],
  targetId: string | null,
  nearMeters = PLACING_NEAR_METERS,
): PlacingCircle[] {
  const circles = overrides.flatMap((item) =>
    item.kind === "custom" && item.name && item.radiusMeters
      ? [{ id: item.id, name: item.name, latitude: item.latitude, longitude: item.longitude, radiusMeters: item.radiusMeters }]
      : [],
  );
  const tree = placeTree(circles);
  const around = new Set(circles.filter((circle) => holds(circle, point)).map((circle) => circle.id));
  return circles
    .filter((circle) => {
      if (circle.id === targetId) return false;
      if (around.has(circle.id) || edgeMeters(point, circle) <= nearMeters) return true;
      const parent = tree.parentOf(circle);
      return !!parent && around.has(parent.id);
    })
    .sort((a, b) => edgeMeters(point, a) - edgeMeters(point, b) || a.id.localeCompare(b.id))
    .slice(0, MAX_PLACING_CIRCLES);
}
