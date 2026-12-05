import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { SpotWithMetrics } from "@shared/app/types";
import { GROUP_ZOOM_MAX } from "@shared/features/map/groupTap";

export { groupTap } from "@shared/features/map/groupTap";
import { groupOpenZoom, type MapLevel } from "@shared/features/map/mapLevels";
import type { LayoutGroup, SpotLayout } from "@shared/features/map/spotLayout";

import type { SpotGroup } from "./spotCardElement";

const OPEN_MAX_ZOOM = 17.5;
const OPEN_PADDING = 96;
const OPEN_DURATION_MS = 450;

export const spotGroupOf = (group: LayoutGroup<SpotWithMetrics>): SpotGroup => ({
  id: group.id,
  name: group.place?.name ?? null,
  place: group.place,
  latitude: group.latitude,
  longitude: group.longitude,
  spots: group.spots,
});

const membersOf = (group: LayoutGroup<SpotWithMetrics>) => group.spots.map((spot) => spot.id).join(",");

// Opening a group fits its posts, and lands at least in the first deeper
// level where it splits, so the group has opened up when the map stops.
export function fitSpotGroup(
  map: MaplibreMap,
  group: LayoutGroup<SpotWithMetrics>,
  level: MapLevel,
  layouts: ReadonlyMap<MapLevel, SpotLayout<SpotWithMetrics>>,
) {
  const bounds = new maplibregl.LngLatBounds();
  for (const spot of group.spots) bounds.extend([spot.longitude, spot.latitude]);
  const members = membersOf(group);
  const floor = groupOpenZoom(level, (deeper) =>
    !!layouts.get(deeper)?.groups.some((other) => other.id === group.id && membersOf(other) === members),
  );
  const camera = map.cameraForBounds(bounds, { padding: OPEN_PADDING });
  const zoom = Math.max(floor, Math.min(camera?.zoom ?? floor, OPEN_MAX_ZOOM));
  map.easeTo({ center: camera?.center ?? bounds.getCenter(), zoom, duration: OPEN_DURATION_MS });
}

// Zooms in on a square without a name (groupTap) so it splits, fitting its
// posts but never past the start of the spots level.
export function zoomIntoGroup(map: MaplibreMap, group: LayoutGroup<SpotWithMetrics>, minZoom: number) {
  const bounds = new maplibregl.LngLatBounds();
  for (const spot of group.spots) bounds.extend([spot.longitude, spot.latitude]);
  const camera = map.cameraForBounds(bounds, { padding: OPEN_PADDING });
  const zoom = Math.max(map.getZoom(), minZoom, Math.min(camera?.zoom ?? minZoom, GROUP_ZOOM_MAX));
  map.easeTo({ center: camera?.center ?? bounds.getCenter(), zoom, duration: OPEN_DURATION_MS });
}
