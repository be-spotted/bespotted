import { HUB_RADIUS_MAX_METERS, HUB_RADIUS_MIN_METERS } from "@shared/features/map/hubCircle";
import type { PlaceHubOverride } from "@shared/features/map/placeHubs";
import type { NewPlaceHubOverride, PlaceHubOverrideChange } from "@shared/lib/api/placeHubsApi";

// The backend limits in backend/src/routes/place_hubs.rs.
export const HUB_NAME_MAX = 80;
export const HUB_SOURCE_NAME_MAX = 120;

export type HubKind = PlaceHubOverride["kind"];
export const HUB_KINDS: readonly HubKind[] = ["custom", "rename", "hidden"];

// Form fields stay strings so a half-typed number is not lost.
export type HubDraft = {
  id: string | null;
  kind: HubKind;
  name: string;
  sourceName: string;
  latitude: string;
  longitude: string;
  radiusMeters: string;
  // Picked on the map: the kind and the tile's name are fixed.
  fromMap?: boolean;
};

export type HubDraftError = "name" | "sourceName" | "latitude" | "longitude" | "radius";

export const emptyHubDraft = (kind: HubKind = "custom"): HubDraft => ({
  id: null,
  kind,
  name: "",
  sourceName: "",
  latitude: "",
  longitude: "",
  radiusMeters: kind === "custom" ? "150" : "",
});

export const draftOfHub = (hub: PlaceHubOverride): HubDraft => ({
  id: hub.id,
  kind: hub.kind,
  name: hub.name ?? "",
  sourceName: hub.sourceName ?? "",
  latitude: String(hub.latitude),
  longitude: String(hub.longitude),
  radiusMeters: hub.radiusMeters == null ? "" : String(hub.radiusMeters),
});

const number = (raw: string) => (raw.trim() ? Number(raw.trim().replace(",", ".")) : Number.NaN);
const textOk = (raw: string, max: number) => {
  const value = raw.trim();
  return value.length > 0 && [...value].length <= max && !/\p{Cc}/u.test(value);
};

export function hubDraftErrors(draft: HubDraft): HubDraftError[] {
  const errors: HubDraftError[] = [];
  if (draft.kind !== "hidden" && !textOk(draft.name, HUB_NAME_MAX)) errors.push("name");
  // The source name is fixed once the override exists, so only new rows check it.
  if (draft.kind !== "custom" && draft.id === null && !textOk(draft.sourceName, HUB_SOURCE_NAME_MAX)) {
    errors.push("sourceName");
  }
  const latitude = number(draft.latitude);
  const longitude = number(draft.longitude);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) errors.push("latitude");
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) errors.push("longitude");
  if (draft.kind === "custom") {
    const radius = number(draft.radiusMeters);
    if (!Number.isInteger(radius) || radius < HUB_RADIUS_MIN_METERS || radius > HUB_RADIUS_MAX_METERS) {
      errors.push("radius");
    }
  }
  return errors;
}

// Only the fields the backend accepts for the kind, so it never refuses a
// field that does not fit (a rename with a radius, a hidden hub with a name).
export function newHubInput(draft: HubDraft): NewPlaceHubOverride {
  const custom = draft.kind === "custom";
  return {
    kind: draft.kind,
    name: draft.kind === "hidden" ? null : draft.name.trim(),
    sourceName: custom ? null : draft.sourceName.trim(),
    latitude: number(draft.latitude),
    longitude: number(draft.longitude),
    radiusMeters: custom ? number(draft.radiusMeters) : null,
  };
}

export function hubChange(draft: HubDraft): PlaceHubOverrideChange {
  return {
    ...(draft.kind === "hidden" ? {} : { name: draft.name.trim() }),
    latitude: number(draft.latitude),
    longitude: number(draft.longitude),
    ...(draft.kind === "custom" ? { radiusMeters: number(draft.radiusMeters) } : {}),
  };
}
