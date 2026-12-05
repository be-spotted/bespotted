// The web map zooms out to all of Poland and pans only around it, so a view is
// never empty far from every post, and the tiles it loads stay the country's.
// Poland's extent, from its outermost points.
export const POLAND_BOUNDS = { west: 14.12, south: 49.0, east: 24.15, north: 54.84 };
// Room around Poland the map may still pan into, in degrees.
const PAN_MARGIN = { longitude: 1.5, latitude: 1 };
// Poland keeps this much room to the view's edges at the farthest zoom.
const FIT_PADDING_PX = 12;
// MapLibre draws a zoom 0 world in a 512px tile.
const WORLD_SIZE_PX = 512;

const mercatorY = (latitude: number) => Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360));
const latitudeOf = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;

export type CountryCamera = {
  minZoom: number;
  // [[west, south], [east, north]], for map.setMaxBounds.
  maxBounds: [[number, number], [number, number]];
};

// Room the farthest view keeps free on each side, for what floats over the
// map: the search and feed pills, the post cards, "+" and locate.
export type CameraInsets = { top: number; right: number; bottom: number; left: number };

const EVEN: CameraInsets = { top: FIT_PADDING_PX, right: FIT_PADDING_PX, bottom: FIT_PADDING_PX, left: FIT_PADDING_PX };

export function countryCamera(width: number, height: number, insets: CameraInsets = EVEN): CountryCamera | null {
  if (!(width > 0) || !(height > 0)) return null;
  const { west, south, east, north } = POLAND_BOUNDS;
  const spanX = (east - west) / 360;
  const spanY = (mercatorY(north) - mercatorY(south)) / (2 * Math.PI);
  const usableWidth = Math.max(1, width - insets.left - insets.right);
  const usableHeight = Math.max(1, height - insets.top - insets.bottom);
  const minZoom = Math.log2(Math.min(usableWidth / spanX, usableHeight / spanY) / WORLD_SIZE_PX);
  // MapLibre zooms in until the view fits the bounds, so they must hold the
  // whole view at the farthest zoom. That view is centred so Poland sits in
  // the middle of the free box, not of the whole map.
  const worldPx = WORLD_SIZE_PX * 2 ** minZoom;
  const viewLongitude = (width / worldPx) * 360;
  const viewY = (height / worldPx) * 2 * Math.PI;
  const viewCenterLongitude = (west + east) / 2 - (((insets.left - insets.right) / 2) / worldPx) * 360;
  const viewCenterY =
    (mercatorY(north) + mercatorY(south)) / 2 + (((insets.top - insets.bottom) / 2) / worldPx) * 2 * Math.PI;
  const westBound = Math.min(viewCenterLongitude - viewLongitude / 2, west - PAN_MARGIN.longitude);
  const eastBound = Math.max(viewCenterLongitude + viewLongitude / 2, east + PAN_MARGIN.longitude);
  const southY = Math.min(viewCenterY - viewY / 2, mercatorY(south - PAN_MARGIN.latitude));
  const northY = Math.max(viewCenterY + viewY / 2, mercatorY(north + PAN_MARGIN.latitude));
  return {
    minZoom,
    maxBounds: [
      [westBound, latitudeOf(southY)],
      [eastBound, latitudeOf(northY)],
    ],
  };
}
