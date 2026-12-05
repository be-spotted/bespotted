import { metersBetween, type PlaceHubOverride } from "./placeHubs";

// A circle still counts as inside another when it pokes out by this much, so
// a building drawn by hand at a campus edge stays the campus's child.
export const CONTAINMENT_TOLERANCE_METERS = 10;

// A place of the tree: a circle an admin added (radiusMeters set) or a point,
// such as a place from the map tiles.
export type TreePlace = {
  id: string;
  latitude: number;
  longitude: number;
  radiusMeters?: number | null;
};

const radiusOf = (place: TreePlace) => place.radiusMeters ?? 0;

const isCircle = (place: TreePlace) => radiusOf(place) > 0;

const contains = (outer: TreePlace, inner: TreePlace) => {
  if (!isCircle(outer)) return false;
  const meters = metersBetween(outer, inner);
  return isCircle(inner)
    ? meters + radiusOf(inner) <= radiusOf(outer) + CONTAINMENT_TOLERANCE_METERS
    : meters <= radiusOf(outer);
};

// Places are ranked by radius, then id. Only a higher-ranked circle can be a
// parent, so two near-equal circles that hold each other within the tolerance
// never become each other's parent, and the tree has no cycles.
const ranksAbove = (outer: TreePlace, inner: TreePlace) =>
  radiusOf(outer) > radiusOf(inner) || (radiusOf(outer) === radiusOf(inner) && outer.id < inner.id);

// The smallest circle that holds this place whole.
export function parentPlace<T extends TreePlace>(place: TreePlace, circles: readonly T[]): T | null {
  let best: T | null = null;
  for (const other of circles) {
    if (other.id === place.id || !ranksAbove(other, place) || !contains(other, place)) continue;
    if (!best || ranksAbove(best, other)) best = other;
  }
  return best;
}

export type PlaceTree<T extends TreePlace> = {
  parentOf: (place: T) => T | null;
  // Whether another circle sits inside this one.
  hasChildCircles: (place: T) => boolean;
  // From the place itself up to its outermost circle.
  chainOf: (place: T) => T[];
};

// The tree of the circles an admin added. A point hangs under the smallest
// circle around it too, but only circles make a parent split.
export function placeTree<T extends TreePlace>(circles: readonly T[]): PlaceTree<T> {
  const parents = new Map<string, T | null>();
  const parentOf = (place: T) => {
    if (!parents.has(place.id)) parents.set(place.id, parentPlace(place, circles));
    return parents.get(place.id) ?? null;
  };
  const withChildren = new Set<string>();
  for (const circle of circles) {
    const parent = parentOf(circle);
    if (parent) withChildren.add(parent.id);
  }
  const chainOf = (place: T) => {
    const chain = [place];
    for (let parent = parentOf(place); parent; parent = parentOf(parent)) chain.push(parent);
    return chain;
  };
  return { parentOf, hasChildCircles: (place) => withChildren.has(place.id), chainOf };
}

const customCircles = <T extends PlaceHubOverride>(hubs: readonly T[]) =>
  hubs.filter((hub) => hub.kind === "custom" && hub.radiusMeters);

// The smallest other custom circle that holds this one whole, within the
// tolerance.
export function containingHub<T extends PlaceHubOverride>(hub: PlaceHubOverride, hubs: readonly T[]): T | null {
  if (hub.kind !== "custom" || !hub.radiusMeters) return null;
  return parentPlace(hub, customCircles(hubs));
}

// The custom circles that have this one as their parent.
export function childHubs<T extends PlaceHubOverride>(hub: PlaceHubOverride, hubs: readonly T[]): T[] {
  if (hub.kind !== "custom" || !hub.radiusMeters) return [];
  const circles = customCircles([...hubs.filter((other) => other.id !== hub.id), hub]);
  return customCircles(hubs).filter((other) => other.id !== hub.id && parentPlace(other, circles)?.id === hub.id);
}
