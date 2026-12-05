import type { MapRef } from "@maplibre/maplibre-react-native";
import React, { useMemo, useSyncExternalStore, type ReactNode, type RefObject } from "react";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import type { MapLevel } from "../mapLevels";
import { mapNoteText } from "../mapPresentation";
import { pinLanding } from "../pinLanding";
import { OpenSpotSource } from "./OpenSpotSource";
import { SpotNoteMarker } from "./SpotNoteMarker";
import { SpotLandingMarker } from "./SpotLandingMarker";
import { useSpotMapMarkers } from "./useSpotMapMarkers";

// The row of the search and account buttons over the top of the map.
export const MAP_TOP_BAR_HEIGHT = 64;
const NO_SPREAD: [number, number] = [0, 0];
const NO_IDS: string[] = [];

export type SpotOverlayInput = {
  // The pins' clock (usePinClock) and the posts whose pins are going out
  // (usePinsGoingOut): an open pin going out goes as any other.
  clock: number;
  isGoingOut: (id: string) => boolean;
  covered: boolean;
  feedSheetHeight: number;
  // Posts inside a square at this level: their pin never grows over it.
  grouped: ReadonlySet<string>;
  initialCamera: { center: [number, number]; zoom: number; bearing: number };
  language: AppLanguage;
  level: MapLevel;
  map: RefObject<MapRef | null>;
  markedSpotId: string | null;
  // A tap on a note is a tap on its pin.
  onPressNote: (spot: SpotWithMetrics) => void;
  placing: boolean;
  showText: boolean;
  size: { width: number; height: number } | null;
  spots: SpotWithMetrics[];
  topUiInset?: number;
  userPosition: [number, number] | null;
};

// The native views over the map: notes over lone pins (only at the spots
// level, as on the web), and the open post's larger pin, drawn by the map.
export function useSpotOverlays(input: SpotOverlayInput): {
  hiddenSpotIds: string[];
  // The notes in view and the posts' fan-out offsets, to find a tap on a note.
  notes: { spot: SpotWithMetrics; shiftX: number }[];
  offsets: ReadonlyMap<string, [number, number]>;
  onCameraMoving: () => void;
  onCameraSettled: (camera: { center: [number, number]; zoom: number; bearing: number }) => void;
  // The post whose larger pin shows.
  openPin: SpotWithMetrics | null;
  overlays: ReactNode;
} {
  const { covered, feedSheetHeight, level, placing, topUiInset } = input;
  const insets = useMemo(
    () => ({ top: Math.round((topUiInset ?? 0) + MAP_TOP_BAR_HEIGHT), right: 8, bottom: feedSheetHeight + 8, left: 8 }),
    [feedSheetHeight, topUiInset],
  );
  const markers = useSpotMapMarkers({
    initialCamera: input.initialCamera,
    insets,
    map: input.map,
    markedSpotId: input.markedSpotId,
    notesShown: level === "spots",
    size: input.size,
    spots: input.spots,
    userPosition: input.userPosition,
  });
  const { markedSpot } = markers;
  const openPin =
    markedSpot && !placing && !covered && !input.grouped.has(markedSpot.id) && !input.isGoingOut(markedSpot.id) ? markedSpot : null;
  // The open pin replaces the map's own drawing of it. A post just published
  // lands first, on a native view, and the map draws it once it has landed.
  const openId = openPin?.id ?? null;
  const landingId = useSyncExternalStore(pinLanding.subscribe, pinLanding.held);
  const landing = !!openId && openId === landingId;
  const hiddenSpotIds = useMemo(() => (openId ? [openId] : NO_IDS), [openId]);
  const overlays = (
    <>
      {!placing &&
        !covered &&
        markers.notes.map(({ spot, shiftX }, rank) => (
          <SpotNoteMarker
            key={spot.id}
            id={spot.id}
            coordinate={[spot.longitude, spot.latitude]}
            hidden={markers.moving}
            onPress={() => input.onPressNote(spot)}
            rank={rank}
            offset={markers.offsets.get(spot.id) ?? NO_SPREAD}
            shiftX={shiftX}
            title={mapNoteText(spot.caption) ?? ""}
          />
        ))}
      <OpenSpotSource
        spot={landing ? null : openPin}
        offset={markers.markedOffset}
        language={input.language}
        clock={input.clock}
        showText={input.showText}
      />
      {openPin && landing ? (
        <SpotLandingMarker
          key={openPin.id}
          clock={input.clock}
          language={input.language}
          offset={markers.markedOffset}
          spot={openPin}
        />
      ) : null}
    </>
  );
  return {
    hiddenSpotIds,
    notes: placing || covered || markers.moving ? [] : markers.notes,
    offsets: markers.offsets,
    onCameraMoving: markers.onCameraMoving,
    onCameraSettled: markers.onCameraSettled,
    openPin,
    overlays,
  };
}
