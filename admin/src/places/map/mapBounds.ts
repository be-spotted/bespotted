import { circleBounds } from "@shared/features/map/hubCircle";
import type { PlaceHubOverride } from "@shared/features/map/placeHubs";

import type { HubDraft } from "../hubRules";

export type LngLatBounds = [[number, number], [number, number]];
export type DraftShape = { latitude: number; longitude: number; radiusMeters: number | null };

// Wrocław, where the first places are; the map opens here with no places.
export const HOME_CENTER: [number, number] = [17.0385, 51.1079];
export const HOME_ZOOM = 12;

const hubBounds = (hub: Pick<PlaceHubOverride, "latitude" | "longitude" | "radiusMeters">): LngLatBounds =>
  hub.radiusMeters
    ? circleBounds(hub, hub.radiusMeters)
    : [[hub.longitude, hub.latitude], [hub.longitude, hub.latitude]];

export function placesBounds(hubs: readonly Pick<PlaceHubOverride, "latitude" | "longitude" | "radiusMeters">[]): LngLatBounds | null {
  if (hubs.length === 0) return null;
  let [[west, south], [east, north]] = hubBounds(hubs[0]);
  for (const hub of hubs.slice(1)) {
    const [[w, s], [e, n]] = hubBounds(hub);
    west = Math.min(west, w);
    south = Math.min(south, s);
    east = Math.max(east, e);
    north = Math.max(north, n);
  }
  return [[west, south], [east, north]];
}

const parse = (raw: string) => (raw.trim() ? Number(raw.trim().replace(",", ".")) : Number.NaN);

// The shape the map can draw for a draft, or null while its point is not a
// valid coordinate yet. A radius out of range still draws, clamped by the form.
export function draftShape(draft: HubDraft): DraftShape | null {
  const latitude = parse(draft.latitude);
  const longitude = parse(draft.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const radius = parse(draft.radiusMeters);
  return {
    latitude,
    longitude,
    radiusMeters: draft.kind === "custom" && Number.isFinite(radius) && radius > 0 ? radius : null,
  };
}

export const coordinateText = (value: number) => value.toFixed(6);
