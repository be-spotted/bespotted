import { INITIAL_CENTER, INITIAL_MAP_ZOOM } from "../../lib/configConstants";
import { feedAreaFromBounds, type FeedArea } from "./feed/feedArea";

// Where the web map opens. A returning visitor never waits: the map starts at
// the camera they last looked at, which for this product is almost always
// their city, unless the place of their last fix lies far from it. Only a
// first visit on the device decides from a position, and only a position far
// from the launch city waits for the post counts per city.

// A city with posts this close counts as the person's surroundings.
export const START_NEAR_CITY_KM = 60;
// Far from every city with posts: the nearest one, where its areas show.
export const START_CITY_ZOOM = 10.6;

type Point = [number, number];
export type StartCity = { latitude: number; longitude: number; count: number };
export type StoredCamera = { center: Point; zoom: number };

export type StartSource = "deep-link" | "last-camera" | "last-fix" | "position" | "nearest-city" | "default";
export type StartCamera = { source: StartSource; center: Point; zoom: number };

const KM_PER_DEGREE = 111.32;

export const distanceKm = ([longitude, latitude]: Point, [otherLongitude, otherLatitude]: Point) =>
  Math.hypot(
    (otherLatitude - latitude) * KM_PER_DEGREE,
    (otherLongitude - longitude) * KM_PER_DEGREE * Math.cos((latitude * Math.PI) / 180),
  );

export const DEFAULT_START: StartCamera = { source: "default", center: INITIAL_CENTER, zoom: INITIAL_MAP_ZOOM };

export type OpeningInput = {
  deepLink: boolean;
  lastCamera: StoredCamera | null;
  // The rounded place of the last position fix on this device.
  lastFix: Point | null;
};

// Decided before the map exists, from what the device stored: final unless
// `decide` is set (a first visit, which may still read a position).
export function openingCamera({ deepLink, lastCamera, lastFix }: OpeningInput): StartCamera & { decide: boolean } {
  if (deepLink) return { ...DEFAULT_START, source: "deep-link", decide: false };
  if (!lastCamera) return { ...DEFAULT_START, decide: true };
  if (lastFix && distanceKm(lastFix, lastCamera.center) > START_NEAR_CITY_KM) {
    return { source: "last-fix", center: lastFix, zoom: INITIAL_MAP_ZOOM, decide: false };
  }
  return { source: "last-camera", center: lastCamera.center, zoom: lastCamera.zoom, decide: false };
}

// A first visit's position near the launch city opens there at once, without
// waiting for the counts.
export const nearLaunchCity = (position: Point) => distanceKm(position, INITIAL_CENTER) <= START_NEAR_CITY_KM;

// A first visit with a position: the person's surroundings when a city with
// live posts is near, else the nearest city with posts. Without counts (or no
// city with posts at all) the person's surroundings.
export function decideFromPosition(position: Point, cities: readonly StartCity[] | null): StartCamera {
  let nearest: StartCity | null = null;
  let nearestKm = Number.POSITIVE_INFINITY;
  for (const city of cities ?? []) {
    if (city.count <= 0) continue;
    const km = distanceKm(position, [city.longitude, city.latitude]);
    if (km < nearestKm) {
      nearest = city;
      nearestKm = km;
    }
  }
  if (!nearest || nearestKm <= START_NEAR_CITY_KM) return { source: "position", center: position, zoom: INITIAL_MAP_ZOOM };
  return { source: "nearest-city", center: [nearest.longitude, nearest.latitude], zoom: START_CITY_ZOOM };
}

const isPoint = (value: unknown): value is Point =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every((part) => typeof part === "number" && Number.isFinite(part)) &&
  Math.abs(value[0]) <= 180 &&
  Math.abs(value[1]) <= 90;

const round3 = (value: number) => Math.round(value * 1000) / 1000;

// A stored camera read back, or null for anything else.
export function parseStoredCamera(raw: string | null): StoredCamera | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const { center, zoom } = value as { center?: unknown; zoom?: unknown };
    if (!isPoint(center) || typeof zoom !== "number" || !Number.isFinite(zoom)) return null;
    return { center, zoom };
  } catch {
    return null;
  }
}

export function parseStoredPoint(raw: string | null): Point | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isPoint(value) ? value : null;
  } catch {
    return null;
  }
}

// Only the camera, rounded to about 100 m: nothing else about the person.
export const storedCameraText = ({ center, zoom }: StoredCamera) =>
  JSON.stringify({ center: center.map(round3), zoom: Math.round(zoom * 10) / 10 });

export const storedPointText = (point: Point) => JSON.stringify(point.map(round3));

const mercatorY = (latitude: number) => Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360));
const latitudeOf = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;

// The area a camera shows on a screen of this size, before the map has one:
// the feed starts on the place the map starts at.
export function startCameraArea({ center, zoom }: StoredCamera, size: { width: number; height: number }): FeedArea {
  const [longitude, latitude] = center;
  const worldPx = 512 * 2 ** zoom;
  const halfLongitude = (size.width / 2 / worldPx) * 360;
  const halfY = (size.height / 2 / worldPx) * 2 * Math.PI;
  const y = mercatorY(latitude);
  return feedAreaFromBounds({
    west: longitude - halfLongitude,
    east: longitude + halfLongitude,
    south: latitudeOf(y - halfY),
    north: latitudeOf(y + halfY),
  });
}
