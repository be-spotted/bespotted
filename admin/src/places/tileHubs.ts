import { applyPlaceHubOverrides, type HubPlace, type PlaceHubOverride } from "@shared/features/map/placeHubs";

import type { HubDraft } from "./hubRules";
import { coordinateText } from "./map/mapBounds";

// A map hub: a meeting place that comes from the map tiles, not from an
// override. The web app names it in Polish first (webapp useTilePlaces), and
// an override matches any name the tile carries.
export type TileHub = { name: string; latitude: number; longitude: number; aliases: string[] };

const NAME_KEYS = ["name", "name:pl", "name_en", "name:en"];

export function tileHubOf(properties: Record<string, unknown>, [longitude, latitude]: readonly number[]): TileHub | null {
  const raw = properties["name:pl"] ?? properties.name;
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const aliases = [
    ...new Set(
      NAME_KEYS.map((key) => properties[key])
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  return { name, latitude, longitude, aliases };
}

const asPlace = (hub: TileHub): HubPlace => ({
  id: `tile:${hub.name}`,
  name: hub.name,
  green: false,
  latitude: hub.latitude,
  longitude: hub.longitude,
  aliases: hub.aliases,
});

// The hide or rename already set on this map hub, matched the way the apps
// match it; a hide wins, as it does on the map.
export function overrideForTileHub(hub: TileHub, overrides: readonly PlaceHubOverride[]): PlaceHubOverride | null {
  const place = asPlace(hub);
  const ordered = [
    ...overrides.filter((override) => override.kind === "hidden"),
    ...overrides.filter((override) => override.kind === "rename"),
  ];
  for (const override of ordered) {
    const [shown] = applyPlaceHubOverrides([place], [override]);
    if (!shown || shown.overrideId === override.id) return override;
  }
  return null;
}

// The exact tile name and point, as the web editor sends them.
export const tileHubDraft = (hub: TileHub, kind: "rename" | "hidden"): HubDraft => ({
  id: null,
  kind,
  name: kind === "rename" ? hub.name : "",
  sourceName: hub.name,
  latitude: coordinateText(hub.latitude),
  longitude: coordinateText(hub.longitude),
  radiusMeters: "",
  fromMap: true,
});
