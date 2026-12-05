import { useMemo, useRef } from "react";

import { placeForPoint, type HubPlace, type PlaceHubOverride } from "./placeHubs";

// The places the map has loaded, and the box [west, south, east, north] they cover.
export type LoadedPlaces = {
  places: HubPlace[];
  area: [number, number, number, number] | null;
};

type DraftHubInput = {
  draftCoordinate: [number, number];
  mapPlaceHubs: LoadedPlaces;
  placeHubOverrides: PlaceHubOverride[];
  placing: boolean;
};

// One empty list, so the places resolved for it stay cached (placeHubs.ts).
const NO_PLACES: HubPlace[] = [];

const inArea = ([longitude, latitude]: [number, number], area: LoadedPlaces["area"]) =>
  !!area && longitude >= area[0] && latitude >= area[1] && longitude <= area[2] && latitude <= area[3];

export const loadedPlacesAt = (coordinate: [number, number], mapPlaceHubs: LoadedPlaces) =>
  inArea(coordinate, mapPlaceHubs.area) ? mapPlaceHubs.places : NO_PLACES;

// The place a new post at this point goes to, by the map's rule.
export const draftPlaceAt = (
  coordinate: [number, number],
  mapPlaceHubs: LoadedPlaces,
  overrides: PlaceHubOverride[],
): HubPlace | null => {
  const [longitude, latitude] = coordinate;
  return placeForPoint({ latitude, longitude }, loadedPlacesAt(coordinate, mapPlaceHubs), overrides);
};

// The place a new post would gather under on the map, following its pin while
// the composer is open. Tile places count only while the map has them loaded
// around the point; the answer found then holds when the map later moves away.
export function useDraftHubPlace(c: DraftHubInput) {
  const { draftCoordinate, mapPlaceHubs, placeHubOverrides, placing } = c;
  const lastCovered = useRef<{ key: string; place: HubPlace | null } | null>(null);
  const draftHubPlace = useMemo(() => {
    if (!placing) return null;
    const key = draftCoordinate.join(",");
    const covered = inArea(draftCoordinate, mapPlaceHubs.area);
    if (!covered && lastCovered.current?.key === key) return lastCovered.current.place;
    const place = draftPlaceAt(draftCoordinate, mapPlaceHubs, placeHubOverrides);
    if (covered) lastCovered.current = { key, place };
    return place;
  }, [draftCoordinate, mapPlaceHubs, placeHubOverrides, placing]);
  return { draftHubName: draftHubPlace?.name ?? null, draftHubPlace };
}
