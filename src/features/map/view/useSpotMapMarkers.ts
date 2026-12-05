import type { MapRef } from "@maplibre/maplibre-react-native";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";

import type { SpotWithMetrics } from "../../../app/types";
import { mapNoteText } from "../mapPresentation";
import { layoutCoLocatedSpots } from "../spotLocationLayout";
import { placeSpotNotes, type MapCamera, type MapSize } from "../spotNotePlacement";
import { eventStartOf } from "../../spots/eventTime";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";
import { SPOT_HUB_LAYER, SPOT_PIN_LAYERS } from "./SpotMarkerLayers";

const SETTLE_MS = 250;
const MEETUP_SOON_MS = 24 * 60 * 60 * 1000;

type Input = {
  // Until the map first reports a move, where it opened.
  initialCamera: MapCamera;
  insets: { top: number; right: number; bottom: number; left: number };
  map: RefObject<MapRef | null>;
  markedSpotId: string | null;
  // Notes show only at the level where every post is its own pin.
  notesShown: boolean;
  size: MapSize | null;
  spots: SpotWithMetrics[];
  userPosition: [number, number] | null;
};

const meetupSoon = (spot: SpotWithMetrics, now: number) => {
  const at = eventStartOf(spot) ?? Number.NaN;
  return Number.isFinite(at) && at >= now - 60 * 60 * 1000 && at - now <= MEETUP_SOON_MS;
};

const pointOf = (feature: GeoJSON.Feature) =>
  feature.geometry.type === "Point" ? (feature.geometry.coordinates as [number, number]) : null;

// Which pins get a note. It needs what the map really drew, so it runs when the
// camera settles and not while it moves.
export function useSpotMapMarkers({ initialCamera, insets, map, markedSpotId, notesShown, size, spots, userPosition }: Input) {
  const [camera, setCamera] = useState<MapCamera>(initialCamera);
  const [moving, setMoving] = useState(false);
  const [notes, setNotes] = useState<{ spot: SpotWithMetrics; shiftX: number }[]>([]);
  const offsets = useMemo(
    () => new Map(layoutCoLocatedSpots(spots).map(({ offset, spot }) => [spot.id, offset])),
    [spots],
  );
  const latest = useRef({ camera, insets, markedSpotId, notesShown, offsets, size, spots, userPosition });
  latest.current = { camera, insets, markedSpotId, notesShown, offsets, size, spots, userPosition };
  const run = useRef(0);
  const markedSpot = useMemo(() => spots.find((spot) => spot.id === markedSpotId) ?? null, [markedSpotId, spots]);
  const markedOffset = (markedSpot && offsets.get(markedSpot.id)) || ([0, 0] as [number, number]);

  const refresh = useCallback(async () => {
    const ticket = ++run.current;
    const now = latest.current;
    if (!now.size || !map.current || !now.notesShown) {
      setNotes([]);
      return;
    }
    // One query for pins and squares: MapLibre RN runs it on the UI thread,
    // right when a pan ends (device test 2 G05).
    let rendered: GeoJSON.Feature[];
    try {
      rendered = await map.current.queryRenderedFeatures({ layers: [...SPOT_PIN_LAYERS, SPOT_HUB_LAYER] });
    } catch {
      return;
    }
    const drawn = rendered.filter((feature) => feature.properties?.kind === "pin");
    const squares = rendered.filter((feature) => feature.properties?.kind !== "pin");
    if (ticket !== run.current) return;
    const byId = new Map(now.spots.map((spot) => [spot.id, spot]));
    const lone = [
      ...new Map(
        drawn.flatMap((feature) => {
          const spot = byId.get(String(feature.properties?.spotId ?? ""));
          return spot && spot.id !== now.markedSpotId ? [[spot.id, spot] as const] : [];
        }),
      ).values(),
    ];
    const nowMs = Date.now();
    setNotes(
      placeSpotNotes({
        avoid: [],
        camera: now.camera,
        clusters: squares.map(pointOf).filter((point): point is [number, number] => !!point),
        insets: now.insets,
        meetupSoon: (spot) => meetupSoon(spot, nowMs),
        offsetOf: (spot) => now.offsets.get(spot.id) ?? [0, 0],
        pinScale: SPOT_PIN_SCALE,
        size: now.size,
        spots: lone,
        title: (spot) => mapNoteText(spot.caption),
        userPosition: now.userPosition,
      }),
    );
  }, [map]);

  useEffect(() => {
    if (moving) return;
    const timer = setTimeout(() => void refresh(), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [camera, markedSpotId, moving, notesShown, refresh, size, spots]);

  const onCameraMoving = useCallback(() => setMoving(true), []);
  const onCameraSettled = useCallback((next: MapCamera) => {
    setCamera(next);
    setMoving(false);
  }, []);

  return { markedOffset, markedSpot, moving, notes, offsets, onCameraMoving, onCameraSettled };
}
