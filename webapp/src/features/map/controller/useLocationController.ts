import { useCallback, useEffect, useRef, useState } from "react";

import {
  decideFixEffect,
  LOCATION_FAILURE_COPY_KEY,
  LOCATION_FAILURE_REASON,
  type FixEffect,
  type ViewSnapshot,
} from "@shared/features/map/location/locationLogic";
import { LOCATION_COPY } from "@shared/features/map/location/locationCopy";

import { bootFix, onBootFix } from "../bootLocation";
import { locationFailureOf } from "./locationFailure";
import type { CoreCtx } from "./useCoreController";

const LOCATE_ZOOM = 15;

const currentPosition = (fresh: boolean) =>
  new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      maximumAge: fresh ? 0 : 120000,
      timeout: 12000,
    });
  });

// Owns the "my location" flow: the silent first fix when permission is
// already granted, the locate button request and the camera move. A fix that
// arrives after the person moved the map or the draft pin only updates the dot.
// The silent fix is rounded in outgoing requests, a locate tap makes it exact
// and a late silent fix never replaces it.
export function useLocationController(c: CoreCtx) {
  const {
    center,
    draftCoordinate,
    fullScreenOpen,
    language,
    mapRef,
    placing,
    setCenter,
    setDraftCoordinate,
    setFeedArea,
    setSearchedPlace,
    setSnack,
    setUserFix,
    track,
  } = c;
  const [locating, setLocating] = useState(false);
  const epochRef = useRef(0);
  const viewRef = useRef({ draft: draftCoordinate, placing });
  viewRef.current = { draft: draftCoordinate, placing };
  const view = (): ViewSnapshot => ({ ...viewRef.current, centers: [center()], interactionEpoch: epochRef.current });

  useEffect(() => {
    epochRef.current += 1;
  }, [fullScreenOpen, placing]);

  const noteLocationInteraction = useCallback(() => {
    epochRef.current += 1;
  }, []);

  const applyLocation = useCallback(
    (next: [number, number], effect: FixEffect, offset?: [number, number]) => {
      setUserFix({ position: next, exact: true });
      if (!effect.moveCamera) return;
      setCenter(next);
      setSearchedPlace(null);
      // "My location" means my surroundings, in the feed as well as on the map.
      setFeedArea(null);
      if (effect.moveDraft) setDraftCoordinate(next);
      const zoom = Math.max(mapRef.current?.getZoom() ?? 0, LOCATE_ZOOM);
      mapRef.current?.flyTo({ center: next, zoom, duration: 500, ...(offset ? { offset } : {}) });
    },
    [mapRef, setCenter, setDraftCoordinate, setFeedArea, setSearchedPlace, setUserFix],
  );

  // The silent first fix started at boot. A fix that came before the screen
  // mounted is already the initial state.
  const [locationPending, setLocationPending] = useState(() => bootFix() === undefined);
  useEffect(() => {
    const take = () => {
      const fix = bootFix();
      if (fix === undefined) return;
      if (fix) setUserFix((current) => current ?? { position: fix, exact: false });
      setLocationPending(false);
    };
    take();
    return onBootFix(take);
  }, [setUserFix]);

  const locate = async (fresh = false, offset?: [number, number]) => {
    if (locating) return;
    track("location_requested", { fresh });
    if (!navigator.geolocation) {
      track("location_failed", { reason: "services_disabled" });
      return setSnack(LOCATION_COPY[language].locationServicesOff);
    }
    setLocating(true);
    const started = view();
    try {
      const position = await currentPosition(fresh);
      applyLocation(
        [position.coords.longitude, position.coords.latitude],
        decideFixEffect(
          true,
          started,
          view(),
          true,
        ),
        offset,
      );
      track("location_resolved", { source: "current" });
    } catch (error) {
      const failure = locationFailureOf(error);
      const denied = failure === "denied";
      track("location_failed", { reason: failure ? LOCATION_FAILURE_REASON[failure] : "exception" });
      setSnack(
        LOCATION_COPY[language][
          denied ? "locationBlockedInBrowser" : failure ? LOCATION_FAILURE_COPY_KEY[failure] : "locationUnavailable"
        ],
      );
    } finally {
      setLocating(false);
    }
  };

  return { applyLocation, locate, locating, locationPending, noteLocationInteraction };
}
