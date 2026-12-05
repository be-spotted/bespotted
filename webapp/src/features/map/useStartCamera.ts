import { useEffect, useRef } from "react";
import type { Map as MaplibreMap } from "maplibre-gl";

import {
  DEFAULT_START,
  decideFromPosition,
  nearLaunchCity,
  type StartCamera,
  type StartCity,
} from "@shared/features/map/startCamera";

import { feedAreaFromBounds } from "@shared/features/map/feed/feedArea";
import type { MapCtx } from "./controller/useTrustPanelsWeb";
import { openingFix, openingMapCamera, START_PENDING_CLASS, storeLastCamera, storeLastFix } from "./startCameraStore";

// A first visit far from the launch city waits this long in all for the post
// counts per city, behind the map's placeholder, then opens on the default.
const FAR_START_WAIT_MS = 1000;
const STORE_DELAY_MS = 1000;
const SAME_CAMERA = 1e-6;

type StartCtx = Pick<MapCtx, "api" | "demo" | "readOnlyGuest" | "setFeedArea" | "sharedPosition">;

// A returning visitor's map is created at its final place (startCameraStore)
// and this only keeps the camera for the next visit. A first visit's map waits
// hidden for its quick position read, opens at once without one or near the
// launch city, and only far from it waits for the counts.
export function useStartCamera(map: MaplibreMap | null, ctx: StartCtx) {
  const latest = useRef(ctx);
  latest.current = ctx;
  useEffect(() => {
    if (!map) return;
    let live = true;
    const container = map.getContainer();
    // Measured against where the map was made, not where it is now: the slot
    // replays a camera request kept from before the map loaded right away.
    const created = openingMapCamera();
    const open = (start: StartCamera) => {
      const { lng, lat } = map.getCenter();
      const untouched =
        Math.abs(lng - created.center[0]) < SAME_CAMERA &&
        Math.abs(lat - created.center[1]) < SAME_CAMERA &&
        Math.abs(map.getZoom() - created.zoom) < SAME_CAMERA;
      if (untouched) map.jumpTo({ center: start.center, zoom: start.zoom });
      if (untouched && start.source === "nearest-city") {
        const bounds = map.getBounds();
        latest.current.setFeedArea(
          feedAreaFromBounds({ west: bounds.getWest(), south: bounds.getSouth(), east: bounds.getEast(), north: bounds.getNorth() }),
        );
      }
      container.classList.remove(START_PENDING_CLASS);
    };
    if (container.classList.contains(START_PENDING_CLASS)) {
      const startedAt = performance.now();
      void (async () => {
        const position = latest.current.demo ? null : await openingFix();
        if (!live) return;
        if (!position) return open(DEFAULT_START);
        if (nearLaunchCity(position)) return open(decideFromPosition(position, null));
        const { api, readOnlyGuest } = latest.current;
        const left = Math.max(0, FAR_START_WAIT_MS - (performance.now() - startedAt));
        const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), left));
        const loaded = api.spots.cities({}, { guest: readOnlyGuest }).then((page) => page.cities, () => null);
        const cities: StartCity[] | null = await Promise.race([loaded, timeout]);
        if (live) open(cities ? decideFromPosition(position, cities) : DEFAULT_START);
      })();
    }
    let storeTimer = 0;
    const store = () => {
      window.clearTimeout(storeTimer);
      storeTimer = window.setTimeout(() => {
        const center = map.getCenter();
        storeLastCamera({ center: [center.lng, center.lat], zoom: map.getZoom() });
      }, STORE_DELAY_MS);
    };
    map.on("moveend", store);
    return () => {
      live = false;
      window.clearTimeout(storeTimer);
      container.classList.remove(START_PENDING_CLASS);
      map.off("moveend", store);
    };
  }, [map]);

  // The rounded place of the last fix, so a next visit far from the stored
  // camera opens there instead.
  const { sharedPosition } = ctx;
  useEffect(() => {
    if (sharedPosition) storeLastFix(sharedPosition);
  }, [sharedPosition]);
}
