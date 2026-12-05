import { useRef, type Dispatch, type RefObject, type SetStateAction } from "react";

import type { MapCenter } from "../mapCenter";

import type { AppLanguage } from "../../../app/types";
import type { TrackEvent } from "../session/useMapSession";
import { LOCATION_COPY } from "./locationCopy";
import { useCurrentLocation } from "./useCurrentLocation";

type LngLat = [number, number];

export type MapCamera = RefObject<{
  flyTo: (target: { center: LngLat; zoom: number; duration: number }) => unknown;
} | null>;

export type MapLocationInput = {
  camera: MapCamera;
  center: MapCenter;
  draftCoordinate: LngLat;
  fullScreenOpen: boolean;
  language: AppLanguage;
  mapZoomRef: RefObject<number | null>;
  placing: boolean;
  setCenter: (center: LngLat) => void;
  setDraftCoordinate: Dispatch<SetStateAction<LngLat>>;
  setSearchedPlace: Dispatch<SetStateAction<LngLat | null>>;
  setSnack: (message: string) => void;
  track: TrackEvent;
};

const LOCATE_ZOOM = 15;

// Locate brings the map to street level and keeps a closer zoom.
export const locateZoom = (current: number | null) => Math.max(current ?? 0, LOCATE_ZOOM);

export function useMapLocation({ camera, center, draftCoordinate, fullScreenOpen, language, mapZoomRef, placing, setCenter, setDraftCoordinate, setSearchedPlace, setSnack, track }: MapLocationInput) {
  const feedScrolledRef = useRef(false);
  const {
    feedPosition,
    locate,
    noteInteraction: noteLocationInteraction,
    ready: locationReady,
    searchBias,
    status: locationStatus,
    syncFeedAnchor,
    userPosition,
  } = useCurrentLocation({
    center,
    draftCoordinate,
    placing,
    sheetOpen: !!fullScreenOpen,
    copy: LOCATION_COPY[language],
    track,
    setSnack,
    isFeedScrolled: () => feedScrolledRef.current,
    onExplicitFix: (next, { moveDraft }) => {
      setCenter(next);
      setSearchedPlace(null);
      if (moveDraft) setDraftCoordinate(next);
      camera.current?.flyTo({ center: next, zoom: locateZoom(mapZoomRef.current), duration: 500 });
    },
  });
  return { feedPosition, feedScrolledRef, locate, locationReady, locationStatus, noteLocationInteraction, searchBias, syncFeedAnchor, userPosition };
}
