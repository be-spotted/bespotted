export type ComposerLevel = "peek" | "expanded" | "full";

export const COMPOSER_LEVELS: readonly ComposerLevel[] = ["peek", "expanded", "full"];

// Composer sheet stops on a phone: its place row, and 60% of the screen, so
// the form fits without scrolling (place, text, media, chips, button). The
// peek is exactly its content: the handle, the place row and its privacy line.
const COMPOSER_PEEK_HEIGHT = 104;
const COMPOSER_HALF_SHARE = 0.6;
const COMPOSER_HALF_MIN_HEIGHT = 371;

export function composerSheetStops(windowHeight: number, bottomInset: number): { peek: number; expanded: number } {
  const peek = Math.min(windowHeight, COMPOSER_PEEK_HEIGHT + bottomInset);
  const expanded = Math.min(
    windowHeight,
    Math.max(Math.round(windowHeight * COMPOSER_HALF_SHARE), COMPOSER_HALF_MIN_HEIGHT + bottomInset),
  );
  return { peek, expanded };
}

const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
const METERS_PER_DEGREE_LATITUDE = 111_320;
// MapLibre draws the world 512 points wide at zoom 0.
const WORLD_POINTS_AT_ZOOM_0 = 512;

/**
 * The camera center that shows `point` in the middle of the map left above a
 * bottom sheet `sheetHeight` points tall, at `zoom`. The web passes the same
 * as a camera offset (offsetAboveSheet).
 */
export function centerAboveSheet(point: [number, number], zoom: number, sheetHeight: number): [number, number] {
  const [longitude, latitude] = point;
  const metersPerPoint =
    (EARTH_CIRCUMFERENCE_M * Math.cos((latitude * Math.PI) / 180)) / (WORLD_POINTS_AT_ZOOM_0 * 2 ** zoom);
  return [longitude, latitude - ((sheetHeight / 2) * metersPerPoint) / METERS_PER_DEGREE_LATITUDE];
}
