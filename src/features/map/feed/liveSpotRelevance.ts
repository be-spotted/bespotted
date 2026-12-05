import { haversineKm } from "./spotMetrics";

// The server rounds a changed place to 0.01°, which is under a kilometre here.
const ROUNDING_MARGIN_KM = 2;
// The radius the server uses for a list with a place but no radius.
export const SERVER_DEFAULT_RADIUS_KM = 80;

// What the feed shows: a place and a radius, or no place (following), where
// any change may matter.
export type LiveFeedView = { anchor: readonly [number, number] | null; radiusKm: number | null };

// `places` are [lat, lng] pairs as the live stream sends them.
export function liveChangeMatters(places: readonly (readonly [number, number])[], view: LiveFeedView) {
  if (!view.anchor) return places.length > 0;
  const anchor = view.anchor;
  const reach = (view.radiusKm ?? SERVER_DEFAULT_RADIUS_KM) + ROUNDING_MARGIN_KM;
  return places.some(([latitude, longitude]) => haversineKm({ latitude, longitude }, anchor) <= reach);
}
