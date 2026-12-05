import { useEffect, useMemo, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MaplibreMap } from "maplibre-gl";

import type { AppLanguage, SpotWithMetrics } from "@shared/app/types";
import type { MapLevel } from "@shared/features/map/mapLevels";
import type { HubPlace, PlaceHub } from "@shared/features/map/placeHubs";
import { HUB_PIN } from "@shared/features/map/spotPin";

import { SPOT_SOURCE_ID } from "./mapLayers";
import { placeHubElement, updatePlaceHubElement } from "./placeHubElement";
import { PIN_ANCHOR_OFFSET } from "./spotPinImages";
import { placeHubsOf, type Layouts } from "./useMapLayout";
import type { TilePlaces } from "./useTilePlaces";

// Upper bound for the spots source to show new data before hub markers swap.
const SWAP_FALLBACK_MS = 300;
// Area a hub marker covers, from its tip: the square plus the note above it.
// Notes of other spots stay out of it.
const hubAvoid = (pinScale: number) => {
  const height = (HUB_PIN.GAP + HUB_PIN.SIZE) * pinScale + 34;
  return { offsetX: 0, offsetY: -height / 2, halfWidth: 100, halfHeight: height / 2 };
};

export type HubObstacle = {
  coordinate: [number, number];
  offsetX: number;
  offsetY: number;
  halfWidth: number;
  halfHeight: number;
};

// What the map knows about places right now, for search and the composer:
// the hubs it shows and the tile places loaded at hub zooms, with the area
// those tiles cover (null when they are missing or still loading).
export type MapPlaceHubs = {
  hubs: PlaceHub<SpotWithMetrics>[];
  places: HubPlace[];
  area: [number, number, number, number] | null;
};

const NO_HUBS: PlaceHub<SpotWithMetrics>[] = [];

type PlaceHubOptions = {
  layouts: Layouts;
  level: MapLevel;
  language: AppLanguage;
  onOpen: (hub: PlaceHub<SpotWithMetrics>) => void;
  onPlacesChange: (snapshot: MapPlaceHubs) => void;
  pinScale: number;
  tilePlaces: TilePlaces;
};

type HubMarker = { marker: maplibregl.Marker; hub: PlaceHub<SpotWithMetrics> };
type HubsByLevel = Map<MapLevel, PlaceHub<SpotWithMetrics>[]>;

const membersKey = (hubs: PlaceHub<SpotWithMetrics>[]) =>
  hubs.map((hub) => `${hub.id}:${hub.spots.map((spot) => spot.id).join(",")}`).join("|");

// A place group is a marker with the place's name over its square. A level
// switch swaps the markers at once, in the frame the map switches its pins.
// New data swaps them only once the spots source shows the matching pins, so
// a post is never drawn twice or missing for a frame.
export function usePlaceHubs(map: MaplibreMap | null, options: PlaceHubOptions) {
  const { layouts, level, language, pinScale, tilePlaces } = options;
  const hubsByLevel = useMemo<HubsByLevel>(
    () => new Map([...layouts].map(([each, layout]) => [each, placeHubsOf(layout)])),
    [layouts],
  );
  const latest = useRef({ ...options, hubsByLevel });
  latest.current = { ...options, hubsByLevel };
  const showRef = useRef<() => void>(() => undefined);
  const showLevelRef = useRef<(next: MapLevel) => void>(() => undefined);
  // MapLayerSection calls this right after it hands new data to the spots
  // source, so the swap waits for that data and not an older event.
  const spotDataAppliedRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!map) return;
    const markers = new Map<string, HubMarker>();
    let shownLevel = latest.current.level;
    let drawnKey: string | null = null;
    let pending = false;
    let pendingDataApplied = false;
    let swapTimer: ReturnType<typeof setTimeout> | undefined;
    let swapFrame = 0;

    const hubsShown = () => latest.current.hubsByLevel.get(shownLevel) ?? [];

    const syncMarkers = () => {
      const { language: lang, pinScale: scale } = latest.current;
      const hubs = hubsShown();
      drawnKey = membersKey(hubs);
      const wanted = new Set(hubs.map((hub) => hub.id));
      for (const [id, entry] of markers) {
        if (wanted.has(id)) continue;
        entry.marker.remove();
        markers.delete(id);
      }
      for (const hub of hubs) {
        let entry = markers.get(hub.id);
        if (!entry) {
          const element = placeHubElement(hub.id, () => {
            const current = markers.get(hub.id);
            if (current) latest.current.onOpen(current.hub);
          });
          const marker = new maplibregl.Marker({ element, anchor: "bottom" })
            .setLngLat([hub.place.longitude, hub.place.latitude])
            .addTo(map);
          entry = { marker, hub };
          markers.set(hub.id, entry);
        }
        entry.hub = hub;
        entry.marker.setOffset([0, PIN_ANCHOR_OFFSET * scale]);
        updatePlaceHubElement(entry.marker.getElement(), hub.place, hub.total ?? hub.spots.length, lang, scale);
      }
    };

    const applyPending = () => {
      clearTimeout(swapTimer);
      cancelAnimationFrame(swapFrame);
      if (!pending) return;
      pending = false;
      syncMarkers();
    };

    showLevelRef.current = (next) => {
      if (next === shownLevel && !pending) return;
      shownLevel = next;
      pending = false;
      clearTimeout(swapTimer);
      cancelAnimationFrame(swapFrame);
      syncMarkers();
    };
    showRef.current = () => {
      // Same groups (new metrics, a new pin scale): nothing moves between the
      // markers and the source, so update at once.
      if (membersKey(hubsShown()) === drawnKey && !pending) {
        syncMarkers();
        return;
      }
      pending = true;
      pendingDataApplied = false;
      clearTimeout(swapTimer);
      swapTimer = setTimeout(applyPending, SWAP_FALLBACK_MS);
    };
    spotDataAppliedRef.current = () => {
      if (pending) pendingDataApplied = true;
    };
    const onSourceData = (event: maplibregl.MapSourceDataEvent) => {
      if (event.sourceId !== SPOT_SOURCE_ID || !event.isSourceLoaded || !pending || !pendingDataApplied) return;
      cancelAnimationFrame(swapFrame);
      swapFrame = requestAnimationFrame(applyPending);
    };
    map.on("sourcedata", onSourceData);
    showRef.current();
    return () => {
      cancelAnimationFrame(swapFrame);
      clearTimeout(swapTimer);
      map.off("sourcedata", onSourceData);
      for (const entry of markers.values()) entry.marker.remove();
      showRef.current = () => undefined;
      showLevelRef.current = () => undefined;
      spotDataAppliedRef.current = () => undefined;
    };
  }, [map]);

  useEffect(() => {
    showRef.current();
  }, [hubsByLevel, language, pinScale]);

  useEffect(() => {
    showLevelRef.current(level);
  }, [level]);

  // City squares are no places to search for or to post at.
  const hubs = (level === "country" ? undefined : hubsByLevel.get(level)) ?? NO_HUBS;
  const publishedKey = useRef("");
  useEffect(() => {
    const { loaded: places, area } = tilePlaces;
    const key = `${membersKey(hubs)}|${places.map((place) => place.id).join(",")}|${area?.map((edge) => edge.toFixed(4)).join(",")}`;
    if (key === publishedKey.current) return;
    publishedKey.current = key;
    latest.current.onPlacesChange({ hubs, places, area });
  }, [hubs, tilePlaces]);

  const hubObstacles = useMemo<HubObstacle[]>(
    () =>
      hubs.map((hub) => ({
        coordinate: [hub.place.longitude, hub.place.latitude] as [number, number],
        ...hubAvoid(pinScale),
      })),
    [hubs, pinScale],
  );

  return {
    hubObstacles,
    showLevel: (next: MapLevel) => showLevelRef.current(next),
    spotDataApplied: () => spotDataAppliedRef.current(),
  };
}
