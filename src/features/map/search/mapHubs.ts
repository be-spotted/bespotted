import { useSyncExternalStore } from "react";

import { valueStore } from "../../../lib/valueStore";
import type { SpotWithMetrics } from "../../../app/types";
import type { PlaceHub } from "../placeHubs";
import type { LayoutGroup, SpotLayout } from "../spotLayout";
import type { MapLevel } from "../mapLevels";

type MapGroup = LayoutGroup<SpotWithMetrics>;

const NO_GROUPS: readonly MapGroup[] = [];

// The groups of the level the map shows, for search, outside React state so a
// level switch does not render the map screen. City squares are no places to
// search for.
const shown = valueStore<readonly MapGroup[]>(NO_GROUPS);

export const mapHubs = {
  get: shown.get,
  find: (id: string) => shown.get().find((group) => group.place && group.id === id) ?? null,
  set: (level: MapLevel, layout: SpotLayout<SpotWithMetrics> | undefined) =>
    shown.set(level === "country" || !layout ? NO_GROUPS : layout.groups),
  subscribe: shown.subscribe,
};

const noGroups = () => NO_GROUPS;

// Read only while search is open: a closed search never renders for the map.
export const useMapHubGroups = (active: boolean) =>
  useSyncExternalStore(mapHubs.subscribe, active ? mapHubs.get : noGroups);

export const namedHubsOf = (groups: readonly MapGroup[]): PlaceHub<SpotWithMetrics>[] =>
  groups.flatMap((group) => (group.place ? [{ id: group.id, place: group.place, spots: group.spots }] : []));
