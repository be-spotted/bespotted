import type { Spot } from "../../app/types";
import { eventStartOf } from "../spots/eventTime";

type SavedSpot = Pick<Spot, "id" | "isMeetup" | "meetupAt" | "meetupStartsAt">;

/** Puts `items` back in the order the server sent (normalizing sorts by post time). */
export function inServerOrder<T extends Pick<Spot, "id">>(server: Pick<Spot, "id">[], items: T[]): T[] {
  const position = new Map(server.map((spot, index) => [spot.id, index]));
  return [...items].sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
}

/**
 * Upcoming events first, soonest at the top; everything else keeps the
 * server's order (newest save first since sort=saved, newest post on an older
 * backend). Computed once per load, so the list does not reshuffle while open.
 */
export function orderSavedSpots<T extends SavedSpot>(spots: T[], now: number): T[] {
  const upcoming: { spot: T; start: number }[] = [];
  const rest: T[] = [];
  for (const spot of spots) {
    const start = eventStartOf(spot);
    if (start !== null && start > now) upcoming.push({ spot, start });
    else rest.push(spot);
  }
  upcoming.sort((a, b) => a.start - b.start);
  return [...upcoming.map((entry) => entry.spot), ...rest];
}
