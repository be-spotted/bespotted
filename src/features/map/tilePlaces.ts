import type { AppLanguage } from "../../app/types";
import { GREEN_POI_CLASSES } from "./mapStyleTuning";
import type { HubPlace } from "./placeHubs";

// Meeting places read from the base map's vector tiles (the "poi" layer of the
// "openmaptiles" source), the same way on the web and in the app.
export const PLACE_SOURCE = "openmaptiles";
export const PLACE_SOURCE_LAYER = "poi";

export type TileArea = [number, number, number, number];
type PlaceFeature = { geometry: { type: string; coordinates?: unknown }; properties?: Record<string, unknown> | null };

const placeName = (properties: Record<string, unknown>, language: AppLanguage) => {
  const value = (language === "pl" ? properties["name:pl"] : properties.name_en) ?? properties.name;
  return typeof value === "string" ? value.trim() : "";
};

const NAME_KEYS = ["name", "name:pl", "name_en", "name:en"];

const placeAliases = (properties: Record<string, unknown>) => [
  ...new Set(
    NAME_KEYS.map((key) => properties[key])
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.trim())
      .filter(Boolean),
  ),
];

// Features repeat across tile edges, so places are keyed by name, class and
// position.
export function tilePlacesOf(features: readonly PlaceFeature[], language: AppLanguage): HubPlace[] {
  const places = new Map<string, HubPlace>();
  for (const feature of features) {
    const coordinates = feature.geometry.coordinates;
    if (feature.geometry.type !== "Point" || !Array.isArray(coordinates)) continue;
    const [longitude, latitude] = coordinates as [number, number];
    const properties = feature.properties ?? {};
    const name = placeName(properties, language);
    if (!name || typeof longitude !== "number" || typeof latitude !== "number") continue;
    const placeClass = String(properties.class ?? "");
    const id = `${placeClass}|${name}|${latitude.toFixed(4)}|${longitude.toFixed(4)}`;
    places.set(id, {
      id,
      name,
      green: GREEN_POI_CLASSES.includes(placeClass),
      latitude,
      longitude,
      aliases: placeAliases(properties),
    });
  }
  return [...places.values()];
}

// The tiles of the view at the zoom the place tiles end at, and their extent.
const PLACE_TILE_ZOOM = 14;
const tileX = (longitude: number, scale: number) => Math.floor(((longitude + 180) / 360) * scale);
const tileY = (latitude: number, scale: number) => {
  const radians = (latitude * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * scale);
};
const tileLongitude = (x: number, scale: number) => (x / scale) * 360 - 180;
const tileLatitude = (y: number, scale: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / scale))) * 180) / Math.PI;

export function viewTilesOf({ west, south, east, north }: { west: number; south: number; east: number; north: number }) {
  const scale = 2 ** PLACE_TILE_ZOOM;
  const [left, right] = [tileX(west, scale), tileX(east, scale)];
  const [top, bottom] = [tileY(north, scale), tileY(south, scale)];
  const keys: string[] = [];
  for (let x = left; x <= right; x += 1) for (let y = top; y <= bottom; y += 1) keys.push(`${x}/${y}`);
  const area: TileArea = [tileLongitude(left, scale), tileLatitude(bottom + 1, scale), tileLongitude(right + 1, scale), tileLatitude(top, scale)];
  return { keys, area };
}

export const placeInArea = (place: HubPlace, [west, south, east, north]: TileArea) =>
  place.longitude >= west && place.longitude <= east && place.latitude >= south && place.latitude <= north;
