import {
  openingCamera,
  startCameraArea,
  parseStoredCamera,
  parseStoredPoint,
  storedCameraText,
  storedPointText,
  type StartCamera,
  type StoredCamera,
} from "@shared/features/map/startCamera";

import { spotIdFromDeepLink } from "../../lib/config";
import type { FeedArea } from "@shared/features/map/feed/feedArea";

const CAMERA_KEY = "bespotted.map.camera.v1";
const FIX_KEY = "bespotted.map.lastFix.v1";
// A first visit with a position far from the launch city: the map waits for
// the counts behind its placeholder until it is decided.
export const START_PENDING_CLASS = "start-pending";

const read = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage full or blocked: the next visit decides again.
  }
};

export const storeLastCamera = (camera: StoredCamera) => write(CAMERA_KEY, storedCameraText(camera));
export const storeLastFix = (point: [number, number]) => write(FIX_KEY, storedPointText(point));

// A first visit asks the browser for a position it already holds, at most
// this long, and never for a new fix.
const CACHED_FIX_MS = 300;

let opening: (StartCamera & { decide: boolean }) | null = null;
let openingFixRead: Promise<[number, number] | null> = Promise.resolve(null);

// Where this page load's map starts, read once from what the device stored,
// so the boot map, the screen's map and the feed all start on the same place.
// A first visit starts its quick position read here, while the map's file
// still loads.
export function openingMapCamera() {
  if (!opening) {
    opening = openingCamera({
      deepLink: spotIdFromDeepLink(window.location.href) !== null,
      lastCamera: parseStoredCamera(read(CAMERA_KEY)),
      lastFix: parseStoredPoint(read(FIX_KEY)),
    });
    if (opening.decide) openingFixRead = cachedFix(CACHED_FIX_MS);
  }
  return opening;
}

export const openingFix = () => openingFixRead;

// The feed starts on the place the map starts at: around the person by
// itself, or the area of the stored camera, measured on the window before the
// map has a size.
export function openingFeedArea(): FeedArea | null {
  const start = openingMapCamera();
  if (start.source !== "last-camera") return null;
  return startCameraArea(start, { width: window.innerWidth, height: window.innerHeight });
}

// A position the browser already holds, without a new fix: only when the
// permission is granted, and never longer than `ms`.
export function cachedFix(ms: number): Promise<[number, number] | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), ms);
    const done = (fix: [number, number] | null) => {
      window.clearTimeout(timer);
      resolve(fix);
    };
    if (!navigator.permissions || !navigator.geolocation) return done(null);
    navigator.permissions
      .query({ name: "geolocation" })
      .then((status) => {
        if (status.state !== "granted") return done(null);
        navigator.geolocation.getCurrentPosition(
          (position) => done([position.coords.longitude, position.coords.latitude]),
          () => done(null),
          { enableHighAccuracy: false, maximumAge: Number.POSITIVE_INFINITY, timeout: ms },
        );
      })
      .catch(() => done(null));
  });
}
