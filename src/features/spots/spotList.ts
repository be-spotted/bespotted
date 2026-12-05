import type { Spot } from "../../app/types";

export const MAX_IN_MEMORY_FEED_SPOTS = 640;
export const MAX_IN_MEMORY_FEED_QUERIES = 6;

export const limitFeedSpots = (
  spots: Spot[],
  limit = MAX_IN_MEMORY_FEED_SPOTS,
) => (spots.length > limit ? spots.slice(spots.length - limit) : spots);

export const distanceCursorForSpot = (
  spot: Spot,
  position: [number, number],
) => {
  const [longitude, latitude] = position;
  const latitudeDelta = spot.latitude - latitude;
  const longitudeDelta =
    (spot.longitude - longitude) * Math.max(0.01, Math.abs(Math.cos((latitude * Math.PI) / 180)));
  return {
    distance: latitudeDelta * latitudeDelta + longitudeDelta * longitudeDelta,
    createdAt: spot.createdAt,
    id: spot.id,
  };
};

export type FeedPageCursor = {
  cursorBefore: string;
  cursorDistance?: number;
  cursorId?: string;
};

// The server orders a nearby page by distance, so the next page starts after
// the last row it sent, not after the oldest spot of the sorted feed.
export const feedPageCursor = (
  page: Spot[],
  position: [number, number] | null | undefined,
): FeedPageCursor | null => {
  const tail = page.at(-1);
  if (!tail) return null;
  if (!position) return { cursorBefore: tail.createdAt };
  const cursor = distanceCursorForSpot(tail, position);
  return {
    cursorDistance: cursor.distance,
    cursorBefore: cursor.createdAt,
    cursorId: cursor.id,
  };
};

export const setBoundedFeedCache = (
  cache: Map<string, Spot[]>,
  key: string,
  spots: Spot[],
) => {
  cache.delete(key);
  cache.set(key, limitFeedSpots(spots));
  while (cache.size > MAX_IN_MEMORY_FEED_QUERIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
};

export const spotListFingerprint = (spot: Spot) =>
  [
    spot.id,
    spot.latitude,
    spot.longitude,
    spot.caption,
    spot.topics,
    spot.isMeetup ? "1" : "0",
    spot.meetupAt ?? "",
    spot.mediaKind ?? "",
    spot.mediaUrl ?? "",
    spot.mediaMime ?? "",
    spot.imageUrl ?? "",
    spot.authorId,
    spot.authorHandle ?? "",
    spot.authorName,
    spot.authorAvatar ?? "",
    spot.createdAt,
    spot.expiresAt ?? "",
    spot.visibility ?? "",
    spot.mine ? "1" : "0",
    spot.likesCount ?? 0,
    spot.savesCount ?? 0,
    spot.repliesCount ?? 0,
    spot.liked ? "1" : "0",
    spot.saved ? "1" : "0",
  ].join("\u0001");
export const areSpotListsEqual = (left: Spot[], right: Spot[]) =>
  left.length === right.length &&
  left.every((spot, index) => {
    const other = right[index];
    return !!other && spotListFingerprint(spot) === spotListFingerprint(other);
  });
