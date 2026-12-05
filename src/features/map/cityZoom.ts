import { INITIAL_CENTER } from "../../lib/configConstants";

// The map never zooms out past one city: the shorter side of the view spans at
// most this much, about Wrocław from end to end.
export const CITY_VIEW_SPAN_METERS = 30_000;
const EARTH_CIRCUMFERENCE_METERS = 40_075_016.686;
// MapLibre draws a zoom 0 world in a 512px tile.
const WORLD_SIZE_PX = 512;

export const cityMinZoom = (width: number, height: number, latitude = INITIAL_CENTER[1]) => {
  const shorterSide = Math.min(width, height);
  if (!(shorterSide > 0)) return 0;
  const worldMeters = EARTH_CIRCUMFERENCE_METERS * Math.cos((latitude * Math.PI) / 180);
  return Math.max(0, Math.log2((worldMeters * shorterSide) / (WORLD_SIZE_PX * CITY_VIEW_SPAN_METERS)));
};
