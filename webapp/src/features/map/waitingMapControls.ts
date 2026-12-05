import { feedAreaFromBounds } from "@shared/features/map/feed/feedArea";
import type { MapControls } from "./MapLayerSection";
import type { MapCamera } from "@shared/features/map/navigation/phoneState";

export type CameraRequest =
  | { kind: "fly"; options: Parameters<MapControls["flyTo"]>[0] }
  | { kind: "jump"; camera: MapCamera };

export type WaitingControls = {
  controls: MapControls;
  // Called once the real map exists: replays the latest camera request and
  // from then on forwards every call, so code that kept these controls from
  // before (a card row that mounted first) still reaches the map.
  adopt: (live: () => MapControls | null) => void;
};

type Subscriber = { callback: () => void; stop: (() => void) | null };
type StartCamera = { center: [number, number]; zoom: number };

// MapLibre's tiles are 512 px: the area a flat, north-up map shows at this
// camera and size, so the first feed request asks for the same map points
// it would with the map already there.
const TILE_PX = 512;
export function boundsAt({ center: [lng, lat], zoom }: StartCamera, [width, height]: [number, number]) {
  const world = TILE_PX * 2 ** zoom;
  const x = ((lng + 180) / 360) * world;
  const y = ((1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2) * world;
  const toLng = (px: number) => (px / world) * 360 - 180;
  const toLat = (py: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / world))) * 180) / Math.PI;
  return { west: toLng(x - width / 2), east: toLng(x + width / 2), north: toLat(y - height / 2), south: toLat(y + height / 2) };
}

// Until the map's file is in, camera requests (a shared post's position, the
// person's location) are kept, and the latest one is where the map starts.
export function waitingControls(start: StartCamera, viewSize: () => [number, number] | null): WaitingControls {
  let pending: CameraRequest | null = null;
  let expected: Parameters<MapControls["loadTilesAhead"]>[0] | null = null;
  let live: (() => MapControls | null) | null = null;
  const subscribers = new Set<Subscriber>();
  const real = () => {
    const next = live?.() ?? null;
    return next === controls ? null : next;
  };
  const controls: MapControls = {
    flyTo: (options) => {
      const map = real();
      if (map) map.flyTo(options);
      else pending = { kind: "fly", options };
    },
    jumpTo: (camera) => {
      const map = real();
      if (map) map.jumpTo(camera);
      else pending = { kind: "jump", camera };
    },
    getZoom: () => real()?.getZoom() ?? start.zoom,
    getCenter: () => real()?.getCenter() ?? null,
    getCamera: () => real()?.getCamera() ?? null,
    isMoving: () => real()?.isMoving() ?? false,
    onMoveEnd: (callback) => {
      const map = real();
      if (map) return map.onMoveEnd(callback);
      const subscriber: Subscriber = { callback, stop: null };
      subscribers.add(subscriber);
      return () => {
        subscribers.delete(subscriber);
        subscriber.stop?.();
      };
    },
    getVisibleArea: () => {
      const map = real();
      if (map) return map.getVisibleArea();
      const size = viewSize();
      return size && !pending ? feedAreaFromBounds(boundsAt(start, size)) : null;
    },
    openGroup: (groupId) => real()?.openGroup(groupId),
    queryFeaturesNear: (point, radius) => real()?.queryFeaturesNear(point, radius) ?? [],
    resize: () => real()?.resize(),
    loadTilesAhead: (cameras) => {
      const map = real();
      if (map) map.loadTilesAhead(cameras);
      else expected = cameras;
    },
  };
  return {
    controls,
    adopt: (next) => {
      live = next;
      const map = real();
      if (!map) return;
      for (const subscriber of subscribers) subscriber.stop = map.onMoveEnd(subscriber.callback);
      const request = pending;
      pending = null;
      if (request?.kind === "jump") map.jumpTo(request.camera);
      else if (request) map.flyTo({ ...request.options, duration: 0, fly: false });
      if (expected) map.loadTilesAhead(expected);
      expected = null;
    },
  };
}
