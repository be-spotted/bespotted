import { isInFeedArea, type FeedArea } from "./feedArea";

type Keyed = { id: string };

// The feed list as last shown, so the next one can be a calm change of it.
export type ShownFeed<T extends Keyed> = {
  // The feed it belongs to: another feed starts a new list.
  key: string;
  // It followed a map area.
  area: boolean;
  list: readonly T[];
};

export type CalmFeedInput<T extends Keyed> = {
  previous: ShownFeed<T> | null;
  key: string;
  // The feed's own list, in the feed's order.
  target: readonly T[];
  // An area the feed is about to show, before its list has arrived.
  pendingArea: FeedArea | null;
  // The feed left its area and its own list has not arrived yet.
  leavingArea: boolean;
  // Posts with full cards the map already holds.
  known: readonly (T & { latitude: number; longitude: number })[];
  // The feed follows a map area.
  areaMode: boolean;
  // The feed's order and filter for a list of posts in an area.
  order: (list: T[], area: FeedArea) => T[];
};

// Posts that stay keep their order; a new post goes right after the post it
// follows in the target order, or first when none does.
export function keepOrder<T extends Keyed>(previousIds: readonly string[], target: readonly T[]): T[] {
  const byId = new Map(target.map((item) => [item.id, item]));
  const result: T[] = [];
  const placed = new Set<string>();
  for (const id of previousIds) {
    const item = byId.get(id);
    if (item && !placed.has(id)) {
      result.push(item);
      placed.add(id);
    }
  }
  let cursor = -1;
  for (const item of target) {
    if (placed.has(item.id)) {
      cursor = result.indexOf(item);
      continue;
    }
    cursor += 1;
    result.splice(cursor, 0, item);
    placed.add(item.id);
  }
  return result;
}

export const sameList = <T>(left: readonly T[], right: readonly T[]) =>
  left.length === right.length && left.every((item, index) => item === right[index]);

// An area feed is ordered from the map's center, which moves with every pan,
// so sorting again on each move would reshuffle the list. Inside one feed the
// list only gains and loses posts; another feed, or going back to the
// surroundings, shows the feed's own order.
export function calmFeedList<T extends Keyed>(input: CalmFeedInput<T>): readonly T[] {
  const { previous, key, target, pendingArea, leavingArea, known, areaMode, order } = input;
  if (!previous || previous.key !== key) return target;
  if (leavingArea) return previous.list;
  if (!areaMode && !pendingArea && previous.area) return target;
  let list: readonly T[] = target;
  if (pendingArea) {
    const preview = order(
      known.filter((spot) => isInFeedArea(spot, pendingArea)),
      pendingArea,
    );
    if (!preview.length) return previous.list;
    list = preview;
  }
  const next = areaMode || pendingArea ? keepOrder(previous.list.map((item) => item.id), list) : list;
  return sameList(next, previous.list) ? previous.list : next;
}
