import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { SpotWithMetrics } from "@shared/app/types";
import type { CountryCities } from "@shared/features/map/countryLayout";
import { levelStartZoom } from "@shared/features/map/mapLevels";
import { PLACE_HUB_MIN_ZOOM, type HubPlace, type PlaceHubOverride } from "@shared/features/map/placeHubs";

import { loadPinPictures } from "./pinPictureStore";
import { pinLookOf, preparePinImages } from "./spotPinImages";
import type { TilePlaces } from "./useTilePlaces";

// The first draw waits at most this long after the map first rests, and never
// longer than the cap after the map exists, so a slow tile or API never leaves
// the map without markers.
const FIRST_DRAW_AFTER_IDLE_MS = 500;
const FIRST_DRAW_CAP_MS = 4000;
// Tile places that load this soon after the map stops still join the move;
// later ones wait for the next move, so a resting map never regroups.
const PLACES_GRACE_MS = 300;
// A load's feed page lands before its points; the map keeps its posts until
// both are in, so a view is laid out once, but never waits longer than this.
const LOAD_HOLD_MS = 1500;
const NO_SPOTS: SpotWithMetrics[] = [];

// The pictures the pins in view show instead of their letters.
const picturesInView = (map: MaplibreMap, spots: SpotWithMetrics[]) => {
  const bounds = map.getBounds();
  const now = Date.now();
  return spots.flatMap((spot) => {
    if (!bounds.contains([spot.longitude, spot.latitude])) return [];
    const { picture } = pinLookOf(spot, now);
    return picture ? [picture] : [];
  });
};

type CalmOptions = {
  spots: SpotWithMetrics[];
  tilePlaces: TilePlaces;
  overrides: PlaceHubOverride[];
  cities: CountryCities | null;
  // The posts for the view (with their points) and the admin's places are in.
  ready: boolean;
};

export type CalmInputs = {
  spots: SpotWithMetrics[];
  places: HubPlace[];
  overrides: PlaceHubOverride[];
  cities: CountryCities | null;
  // The change came with data, not with the user's zoom: it cross-fades in place.
  calm: boolean;
};

// The map shows its markers once, settled: nothing is drawn until what the
// level needs has arrived (or the wait runs out). After that a level switch is
// the user's and animates (useGroupTransitions), while data that lands never
// splits or merges in front of them: it cross-fades in place, unless a post
// published after the page opened joins a group. Tile places read after the
// map rests wait for the next move.
export function useCalmLayoutInputs(
  map: MaplibreMap | null,
  { spots, tilePlaces, overrides, cities, ready }: CalmOptions,
): CalmInputs {
  const [waitedOut, setWaitedOut] = useState(false);
  const [, setMoves] = useState(0);
  const [holdOver, setHoldOver] = useState(false);
  const released = useRef(false);
  const placesUsed = useRef(tilePlaces.known);
  const knownPlaces = useRef(tilePlaces.known);
  knownPlaces.current = tilePlaces.known;
  const stoppedAt = useRef(0);
  const openedAt = useRef(Date.now());
  useEffect(() => {
    if (!map) return;
    let idleTimer = 0;
    const capTimer = window.setTimeout(() => setWaitedOut(true), FIRST_DRAW_CAP_MS);
    const onIdle = () => {
      idleTimer = window.setTimeout(() => setWaitedOut(true), FIRST_DRAW_AFTER_IDLE_MS);
    };
    // A move adopts the tile places read since the last one; with none new it
    // renders nothing.
    const onStart = () => {
      if (knownPlaces.current !== placesUsed.current) setMoves((count) => count + 1);
    };
    const onEnd = () => {
      stoppedAt.current = performance.now();
    };
    map.once("idle", onIdle);
    map.on("movestart", onStart);
    map.on("moveend", onEnd);
    return () => {
      window.clearTimeout(capTimer);
      window.clearTimeout(idleTimer);
      map.off("idle", onIdle);
      map.off("movestart", onStart);
      map.off("moveend", onEnd);
    };
  }, [map]);
  useEffect(() => {
    setHoldOver(false);
    if (ready) return;
    const timer = window.setTimeout(() => setHoldOver(true), LOAD_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [ready]);
  // Pictures never hold the markers back: a pin shows a plain face until its
  // picture is in (never a letter that the photo then replaces), then the
  // picture fills it in place. The ones in view are
  // asked for first, and the pins are painted while the rest loads.
  useEffect(() => {
    if (!map || released.current) return;
    loadPinPictures(picturesInView(map, spots));
    preparePinImages(map, spots, Date.now());
  }, [map, spots]);
  // At the Hubs levels the tile places of the view decide the hubs.
  const tilesReady = !!map && (map.getZoom() < PLACE_HUB_MIN_ZOOM || tilePlaces.area !== null);
  // At the country level the city counts decide the squares.
  const citiesReady = !!map && (map.getZoom() >= levelStartZoom("areas") || cities !== null);
  const inputsReady = ready && tilesReady && citiesReady;
  if (!released.current && map && (waitedOut || inputsReady)) released.current = true;
  // On a slow connection the wait runs out first; the map then shows the posts
  // it already has (this visit's or the stored ones) rather than none, and the
  // load that lands later changes them in place.
  const held = useRef<SpotWithMetrics[]>(NO_SPOTS);
  if (released.current && (ready || holdOver || held.current === NO_SPOTS)) held.current = spots;
  const shown = held.current;
  const citiesShown = released.current ? cities : null;
  if (!released.current || !map || map.isMoving() || performance.now() - stoppedAt.current < PLACES_GRACE_MS) {
    placesUsed.current = tilePlaces.known;
  }
  const places = placesUsed.current;

  // Every kept post's picture is fetched ahead, so a pin that shows up on a
  // zoom already has it instead of switching from its letter.
  useEffect(() => {
    if (!released.current) return;
    const now = Date.now();
    loadPinPictures(shown.flatMap((spot) => pinLookOf(spot, now).picture ?? []));
  }, [shown]);

  const drawn = useRef<SpotWithMetrics[] | null>(null);
  const calm = useMemo(() => {
    const before = drawn.current;
    if (!before || before === NO_SPOTS) return true;
    const old = new Set(before.map((spot) => spot.id));
    return !shown.some((spot) => !old.has(spot.id) && Date.parse(spot.createdAt) >= openedAt.current);
  }, [shown, places, overrides, citiesShown]);
  useEffect(() => {
    drawn.current = shown;
  }, [shown]);
  return { spots: shown, places, overrides, cities: citiesShown, calm };
}
