import { screenPointOf, type MapCamera, type MapSize } from "../spotNotePlacement";
import type { LayoutGroup } from "../spotLayout";

type Located = { id: string; latitude: number; longitude: number };

export const HUB_LABEL_MAX_WIDTH = 150;
// Room a place name keeps from the map's edges (webapp hubLabelInset.ts).
const EDGE = 12;
// The label's padding and border, and about one 13px character.
const LABEL_FRAME = 26;
const CHAR_WIDTH = 7.2;

// A place name's width on screen, estimated from its text, never past the cap.
export const hubLabelWidth = (name: string, more: string | null) =>
  Math.min(HUB_LABEL_MAX_WIDTH, LABEL_FRAME + (name.length + (more ? more.length + 1 : 0)) * CHAR_WIDTH);

// How far a name moves sideways to stay inside the screen while its tail keeps
// pointing at the square (the newer web phone country view).
export function hubLabelShift(group: Located, width: number, camera: MapCamera, size: MapSize) {
  const { x } = screenPointOf([group.longitude, group.latitude], camera, size);
  const half = width / 2;
  if (x - half < EDGE) return EDGE - (x - half);
  if (x + half > size.width - EDGE) return size.width - EDGE - (x + half);
  return 0;
}

// The sideways shift of a place's name at this camera, 0 while unknown.
export function hubLabelShiftFor(
  group: Located & { place: { name: string; mergedCities?: number } | null },
  camera: MapCamera | null,
  size: MapSize | null,
) {
  const place = group.place;
  if (!camera || !size || !place) return 0;
  return Math.round(hubLabelShift(group, hubLabelWidthOf(place), camera, size));
}

export const hubLabelWidthOf = (place: { name: string; mergedCities?: number }) =>
  hubLabelWidth(place.name, place.mergedCities ? `+${place.mergedCities}` : null);

// The city square a row or card points at: its own, or the one of the
// neighbour it merged into, the nearest square to it.
export function highlightedCityGroup<T extends Located>(
  groups: readonly LayoutGroup<T>[] | undefined,
  city: { latitude: number; longitude: number } | null | undefined,
) {
  if (!groups || !city) return null;
  let best: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const group of groups) {
    if (group.kind !== "city") continue;
    const distance = Math.hypot(group.latitude - city.latitude, group.longitude - city.longitude);
    if (distance < bestDistance) {
      best = group.id;
      bestDistance = distance;
    }
  }
  return best;
}
