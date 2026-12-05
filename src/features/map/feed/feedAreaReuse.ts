import { areaContains, coversMostOf, isInFeedArea, type FeedArea } from "./feedArea";

// What the list on screen holds for an area. `complete`: every post of the
// area, because its page was not full.
export type AreaList = { base: string; area: FeedArea; complete: boolean };

// A list that holds every post of its area needs no new load for an area
// inside it: its posts are the ones of that list that lie in it. The list on
// screen already has every like, edit, delete and live update since it loaded.
export function reusableAreaList<T extends { latitude: number; longitude: number }>(
  shown: AreaList | null,
  list: readonly T[],
  base: string,
  area: FeedArea,
) {
  if (!shown || shown.base !== base || !shown.complete || !areaContains(shown.area, area)) return null;
  return list.filter((spot) => isInFeedArea(spot, area));
}

// What a start shows from the list the device kept, until the first page
// arrives. A list around the position shows only for a list around the
// position. For a map area it shows its posts inside the area, when it was
// the list around the position, of about the same area or of one around it.
export function keptListFor<T extends { latitude: number; longitude: number }>(
  kept: { spots: T[]; area: FeedArea | null },
  area: FeedArea | null,
): T[] {
  if (!area) return kept.area ? [] : kept.spots;
  if (kept.area && !coversMostOf(kept.area, area) && !areaContains(kept.area, area)) return [];
  return kept.spots.filter((spot) => isInFeedArea(spot, area));
}
