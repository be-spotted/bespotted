// How the map moves to the pin of the card in view on a phone: a short pan for
// a neighbour, a fly only for a pin far off screen, a jump with reduced motion.

type LngLat = [number, number];

export type FeedCameraMove =
  | { kind: "none" }
  | { kind: "jump" }
  | { kind: "ease"; duration: number }
  | { kind: "fly"; duration: number };

export const EASE_MIN_MS = 260;
export const EASE_MAX_MS = 350;
export const FLY_MS = 400;
// Posts in a feed are often a kilometre or more apart, several screens at
// street level, and a quick pan still reads well there. Past this many screen
// widths it only smears, so the camera flies; so does a zoom of more than one
// level, which a quick pan cuts short.
const FAR_SCREENS = 8;
const FAR_ZOOM = 1;
const TILE_SIZE = 512;

const world = ([lng, lat]: LngLat, zoom: number): LngLat => {
  const size = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return [
    ((lng + 180) / 360) * size,
    (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  ];
};

// On-screen distance from where the pin is now to where the move puts it:
// the map center shifted by `offset`.
export function pinDistancePx(center: LngLat, pin: LngLat, zoom: number, offset: LngLat) {
  const [cx, cy] = world(center, zoom);
  const [px, py] = world(pin, zoom);
  return Math.hypot(px - cx - offset[0], py - cy - offset[1]);
}

export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

export function planFeedCameraMove({
  distancePx,
  zoomFrom,
  zoomTo,
  screenPx,
  reducedMotion,
}: {
  distancePx: number;
  zoomFrom: number;
  zoomTo: number;
  screenPx: number;
  reducedMotion: boolean;
}): FeedCameraMove {
  const zooms = Math.abs(zoomTo - zoomFrom) > 0.01;
  if (distancePx < 1 && !zooms) return { kind: "none" };
  if (reducedMotion) return { kind: "jump" };
  const screens = distancePx / Math.max(screenPx, 1);
  if (screens > FAR_SCREENS || Math.abs(zoomTo - zoomFrom) > FAR_ZOOM) return { kind: "fly", duration: FLY_MS };
  const share = Math.min(1, screens / FAR_SCREENS);
  return { kind: "ease", duration: Math.round(EASE_MIN_MS + (EASE_MAX_MS - EASE_MIN_MS) * share) };
}
