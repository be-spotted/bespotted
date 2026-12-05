import { METERS_PER_DEGREE_LATITUDE, METERS_PER_DEGREE_LONGITUDE } from "./placeHubs";

export const HUB_RADIUS_MIN_METERS = 30;
export const HUB_RADIUS_MAX_METERS = 1000;

type LatLng = { latitude: number; longitude: number };

export const clampHubRadius = (meters: number) =>
  Math.round(Math.min(HUB_RADIUS_MAX_METERS, Math.max(HUB_RADIUS_MIN_METERS, meters)));

const longitudeScale = (latitude: number) =>
  METERS_PER_DEGREE_LONGITUDE * Math.cos((latitude * Math.PI) / 180);

// The point this many meters from the center, at a bearing in radians
// counted clockwise from north.
export const pointAtBearing = (center: LatLng, meters: number, bearing: number): LatLng => ({
  latitude: center.latitude + (meters * Math.cos(bearing)) / METERS_PER_DEGREE_LATITUDE,
  longitude: center.longitude + (meters * Math.sin(bearing)) / longitudeScale(center.latitude),
});

export const bearingBetween = (center: LatLng, point: LatLng) =>
  Math.atan2(
    (point.longitude - center.longitude) * longitudeScale(center.latitude),
    (point.latitude - center.latitude) * METERS_PER_DEGREE_LATITUDE,
  );

// A closed ring of [longitude, latitude] pairs around the center, measured
// with the same scale the hub rules use, so the drawn edge is where a post
// stops joining the place.
export const circleRing = (center: LatLng, radiusMeters: number, steps = 64): [number, number][] => {
  const ring: [number, number][] = [];
  for (let step = 0; step < steps; step += 1) {
    const point = pointAtBearing(center, radiusMeters, (step / steps) * 2 * Math.PI);
    ring.push([point.longitude, point.latitude]);
  }
  ring.push(ring[0]);
  return ring;
};

export const circleBounds = (center: LatLng, radiusMeters: number): [[number, number], [number, number]] => {
  const north = pointAtBearing(center, radiusMeters, 0);
  const east = pointAtBearing(center, radiusMeters, Math.PI / 2);
  const dLat = north.latitude - center.latitude;
  const dLng = east.longitude - center.longitude;
  return [
    [center.longitude - dLng, center.latitude - dLat],
    [center.longitude + dLng, center.latitude + dLat],
  ];
};
