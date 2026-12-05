import { useSyncExternalStore } from "react";

import { feedAreaFromBounds, type FeedArea } from "../feed/feedArea";
import { levelForZoom } from "../mapLevels";
import type { MapCamera } from "../navigation/phoneState";
import { screenPointOf } from "../spotNotePlacement";

// The map's camera where the rest of the app can read it without a render per
// frame: the last camera at rest, and the moments the feed follows the map.
// Long enough to join a pan with the zoom that follows it, as on the web.
export const FEED_AREA_DELAY_MS = 350;

type Bounds = [west: number, south: number, east: number, north: number];
export type MapRest = MapCamera & { bounds: Bounds };

// "preview": the map came to rest after a move the feed follows; the posts
// already known there may show. "show": it stayed at rest, the feed loads the
// area.
export type MapAreaEvent = "preview" | "show";
type Listener = (event: MapAreaEvent) => void;

let rest: MapRest | null = null;
let moving = false;
// The person's own gesture is under way: locate stops showing "centered".
let userMoving = false;
const moveListeners = new Set<() => void>();
let held = false;
const heldListeners = new Set<() => void>();
// Until when the next camera move counts as the person's. A move that never
// happens (the map is already there) must not hand that over to a later move
// the code makes, such as a card's pan.
const FOLLOW_WINDOW_MS = 3000;
let followUntil = 0;
let showTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<Listener>();
const restListeners = new Set<() => void>();
const nearbyListeners = new Set<() => void>();

const emit = (event: MapAreaEvent) => {
  for (const listener of listeners) listener(event);
};

export const mapView = {
  getRest: () => rest,
  getCamera: (): MapCamera | null =>
    rest ? { center: rest.center, zoom: rest.zoom, bearing: rest.bearing, pitch: rest.pitch } : null,
  isMoving: () => moving,
  getVisibleArea: (): FeedArea | null => {
    if (!rest) return null;
    const [west, south, east, north] = rest.bounds;
    return feedAreaFromBounds({ west, south, east, north });
  },
  // The next move is the person's even though the code makes it (a tap on a
  // group or a city zooms in): the feed follows it.
  followNextMove: () => {
    followUntil = Date.now() + FOLLOW_WINDOW_MS;
  },
  // While a post is placed or written the feed stays where it is.
  setHeld: (next: boolean) => {
    if (held === next) return;
    held = next;
    if (held) clearTimeout(showTimer);
    for (const listener of heldListeners) listener();
  },
  isHeld: () => held,
  subscribeHeld: (listener: () => void) => {
    heldListeners.add(listener);
    return () => {
      heldListeners.delete(listener);
    };
  },
  moveStarted: (byUser: boolean) => {
    moving = true;
    if (byUser) clearTimeout(showTimer);
    if (byUser && !userMoving) {
      userMoving = true;
      for (const listener of moveListeners) listener();
    }
  },
  isUserMoving: () => userMoving,
  subscribeUserMoves: (listener: () => void) => {
    moveListeners.add(listener);
    return () => {
      moveListeners.delete(listener);
    };
  },
  settled: (next: MapRest, byUser: boolean) => {
    rest = next;
    moving = false;
    if (userMoving) {
      userMoving = false;
      for (const listener of moveListeners) listener();
    }
    for (const listener of restListeners) listener();
    const follows = byUser || Date.now() < followUntil;
    // At the country level the cities replace the feed's area.
    if (!follows || levelForZoom(next.zoom, null) === "country") return;
    followUntil = 0;
    if (held) return;
    emit("preview");
    clearTimeout(showTimer);
    showTimer = setTimeout(() => {
      if (!moving && !held) emit("show");
    }, FEED_AREA_DELAY_MS);
  },
  // Locate, or the camera API going back to the person's surroundings: the
  // feed drops the map's area (useMapFeedArea).
  requestNearby: () => {
    for (const listener of nearbyListeners) listener();
  },
  subscribeNearby: (listener: () => void) => {
    nearbyListeners.add(listener);
    return () => {
      nearbyListeners.delete(listener);
    };
  },
  // Every time the map comes to rest, whoever moved it.
  subscribeRest: (listener: () => void) => {
    restListeners.add(listener);
    return () => {
      restListeners.delete(listener);
    };
  },
  subscribe: (listener: Listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  // A new map screen starts without the last one's camera.
  reset: () => {
    clearTimeout(showTimer);
    rest = null;
    moving = false;
    userMoving = false;
    held = false;
    followUntil = 0;
  },
};

// The camera at rest, for what is placed once the map stops (place names kept
// inside the screen); renders once per rest, never per frame.
export const useMapRest = () => useSyncExternalStore(mapView.subscribeRest, mapView.getRest);

// Whether the map rests centred on the person (webapp mapCentered.ts): within
// 24px of the middle, and only from street level, where that means anything.
const CENTERED_TOLERANCE_PX = 24;
const CENTERED_MIN_ZOOM = 12;
export const restsCenteredOn = (camera: Pick<MapCamera, "center" | "zoom"> | null, position: [number, number] | null) => {
  if (!camera || !position || camera.zoom < CENTERED_MIN_ZOOM) return false;
  const { x, y } = screenPointOf(position, { center: camera.center, zoom: camera.zoom, bearing: 0 }, { width: 0, height: 0 });
  return Math.hypot(x, y) <= CENTERED_TOLERANCE_PX;
};

// Centred on the person while the map rests there; off as soon as a gesture
// starts. Renders once per gesture and per rest, never per frame.
export function useLocationCentered(position: [number, number] | null) {
  const camera = useMapRest();
  const dragging = useSyncExternalStore(mapView.subscribeUserMoves, mapView.isUserMoving);
  return !dragging && restsCenteredOn(camera, position);
}
