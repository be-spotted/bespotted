export type FeedArea = { center: [number, number]; radiusKm: number };

const KM_PER_DEGREE = 111.32;
// The API clamps radiusKm to this range (backend/src/routes/spots.rs).
const MIN_RADIUS_KM = 0.5;
const MAX_RADIUS_KM = 80;
// The radius the API uses when a list asks for none.
export const DEFAULT_FEED_RADIUS_KM = MAX_RADIUS_KM;

const roundTo = (value: number, digits: number) => Number(value.toFixed(digits));

const lngDegreesToKm = (degrees: number, latitude: number) =>
  degrees * KM_PER_DEGREE * Math.max(0.01, Math.cos((latitude * Math.PI) / 180));

// The API filters by a box around the center, so half the longer side of the
// view is the smallest radius that still covers all of it.
export function feedAreaFromBounds(bounds: {
  west: number;
  south: number;
  east: number;
  north: number;
}): FeedArea {
  const latitude = (bounds.south + bounds.north) / 2;
  const halfWidthKm = lngDegreesToKm((bounds.east - bounds.west) / 2, latitude);
  const halfHeightKm = ((bounds.north - bounds.south) / 2) * KM_PER_DEGREE;
  const radiusKm = Math.min(
    MAX_RADIUS_KM,
    Math.max(MIN_RADIUS_KM, Math.ceil(Math.max(halfWidthKm, halfHeightKm) * 10) / 10),
  );
  return {
    center: [roundTo((bounds.west + bounds.east) / 2, 3), roundTo(latitude, 3)],
    radiusKm,
  };
}

// The box isInFeedArea covers, for routes that take one.
export function feedAreaBounds({ center: [longitude, latitude], radiusKm }: FeedArea) {
  const latitudeDelta = radiusKm / KM_PER_DEGREE;
  const longitudeDelta = radiusKm / lngDegreesToKm(1, latitude);
  return {
    west: longitude - longitudeDelta,
    south: latitude - latitudeDelta,
    east: longitude + longitudeDelta,
    north: latitude + latitudeDelta,
  };
}

export function isInFeedArea(
  spot: { latitude: number; longitude: number },
  { center: [longitude, latitude], radiusKm }: FeedArea,
) {
  return (
    Math.abs(spot.latitude - latitude) * KM_PER_DEGREE <= radiusKm &&
    lngDegreesToKm(Math.abs(spot.longitude - longitude), latitude) <= radiusKm
  );
}

const boxGap = ([lngA, latA]: [number, number], [lngB, latB]: [number, number]) => ({
  northSouthKm: Math.abs(latA - latB) * KM_PER_DEGREE,
  eastWestKm: lngDegreesToKm(Math.abs(lngA - lngB), latA),
});

// The inner area's box lies inside the outer one's.
export function areaContains(outer: FeedArea, inner: FeedArea) {
  const { northSouthKm, eastWestKm } = boxGap(outer.center, inner.center);
  return Math.max(northSouthKm, eastWestKm) + inner.radiusKm <= outer.radiusKm + 0.001;
}

// Share of the radius a move must exceed to count as a new area.
const SAME_AREA_SHARE = 0.03;

// A move too small to change what the area shows.
export function nearlySameArea(a: FeedArea, b: FeedArea) {
  const { northSouthKm, eastWestKm } = boxGap(a.center, b.center);
  const tolerance = a.radiusKm * SAME_AREA_SHARE;
  return Math.abs(a.radiusKm - b.radiusKm) <= tolerance && Math.max(northSouthKm, eastWestKm) <= tolerance;
}

// The outer area shows most of the inner one: the centers lie within a
// quarter of the inner radius and the outer area is not much smaller.
export function coversMostOf(outer: FeedArea, inner: FeedArea) {
  const { northSouthKm, eastWestKm } = boxGap(outer.center, inner.center);
  return Math.max(northSouthKm, eastWestKm) <= inner.radiusKm * 0.25 && outer.radiusKm >= inner.radiusKm * 0.75;
}
