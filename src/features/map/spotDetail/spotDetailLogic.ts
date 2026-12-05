import type { SpotWithMetrics } from "../../../app/types";

const NEAREST_SPOT_MAX_KM = 0.12;

export const spotOpenedMetrics = (
  spot: Pick<
    SpotWithMetrics,
    "distanceKm" | "imageUrl" | "isMeetup" | "repliesCount" | "likesCount"
  >,
) => ({
  distance_km: Number.isFinite(spot.distanceKm)
    ? Math.round(spot.distanceKm * 100) / 100
    : null,
  has_image: !!spot.imageUrl,
  is_meetup: !!spot.isMeetup,
  replies_count: spot.repliesCount ?? 0,
  likes_count: spot.likesCount ?? 0,
});

export const isSpotOrClusterFeature = (feature: {
  properties?: Record<string, unknown> | null;
}) =>
  !!feature.properties?.spotId ||
  typeof feature.properties?.cluster_id === "number" ||
  typeof feature.properties?.groupId === "string";

export function nearestSpotInReach<T extends { id: string }>(
  spots: T[],
  distanceKm: (spot: T) => number,
  hiddenSpotIds?: Set<string>,
) {
  let nearest: T | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const spot of spots) {
    if (hiddenSpotIds?.has(spot.id)) continue;
    const distance = distanceKm(spot);
    if (distance < nearestDistance) {
      nearest = spot;
      nearestDistance = distance;
    }
  }
  return nearestDistance <= NEAREST_SPOT_MAX_KM ? nearest : null;
}
