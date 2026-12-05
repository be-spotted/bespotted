import { INITIAL_MAP_ZOOM } from "../../lib/configConstants";
import { pinDistancePx, planFeedCameraMove, type FeedCameraMove } from "./feed/feedCamera";
import { levelStartZoom } from "./mapLevels";
import type { MapCamera } from "./navigation/phoneState";

// A focused post's pin always stands alone: past the hubs and groups, as on
// the web (useFeedCardFocus FOCUS_ZOOM).
export const FOCUS_ZOOM = levelStartZoom("spots") + 0.2;

type LngLat = [number, number];

export type FocusOptions = {
  // The map under the top buttons and above the cards, where the pin goes.
  topInset: number;
  bottomInset: number;
  reducedMotion: boolean;
};

export type FocusPlan = { center: LngLat; zoom: number; move: FeedCameraMove };

// Where the camera goes for a card and how: a short pan for a neighbour, a fly
// for a pin far away or a big zoom, a jump with reduced motion.
export function planSpotFocus(
  from: Pick<MapCamera, "center" | "zoom"> | null,
  spot: { latitude: number; longitude: number },
  { topInset, bottomInset, reducedMotion }: FocusOptions,
  screenPx: number,
): FocusPlan {
  const center: LngLat = [spot.longitude, spot.latitude];
  const zoomFrom = from?.zoom ?? INITIAL_MAP_ZOOM;
  const zoom = Math.max(zoomFrom, FOCUS_ZOOM);
  if (!from) return { center, zoom, move: { kind: "jump" } };
  const offset: LngLat = [0, (topInset - bottomInset) / 2];
  const move = planFeedCameraMove({
    distancePx: pinDistancePx(from.center, center, zoomFrom, offset),
    zoomFrom,
    zoomTo: zoom,
    screenPx,
    reducedMotion,
  });
  return { center, zoom, move };
}

