export type TileCoord = { z: number; x: number; y: number };

/**
 * A camera and the map element's size in CSS pixels. The camera point sits
 * `shiftX`/`shiftY` screen pixels away from the element's middle when the
 * map has padding or an offset. `bearing` is in degrees, as maplibre's.
 */
export type CoverView = {
  lng: number;
  lat: number;
  zoom: number;
  width: number;
  height: number;
  shiftX?: number;
  shiftY?: number;
  bearing?: number;
};

export type TileRange = { minzoom: number; maxzoom: number; tileSize: number };

const WORLD_TILE_PX = 512;
const MAX_LAT = 85.051129;
const MAX_TILES = 64;

/**
 * The zoom maplibre parses a vector tile for. Past the source's last zoom it
 * loads the same file but parses it again for every whole zoom.
 */
export const parseZoomFor = (zoom: number, range: TileRange) => Math.floor(zoom + Math.log2(WORLD_TILE_PX / range.tileSize));

/** The tile zoom maplibre loads for a map zoom, or null below the source's first zoom. */
export function tileZoomFor(zoom: number, range: TileRange) {
  const z = parseZoomFor(zoom, range);
  if (z < range.minzoom) return null;
  return Math.min(z, range.maxzoom);
}

const unit = (lng: number, lat: number) => {
  const sin = Math.sin((Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180);
  return { x: (lng + 180) / 360, y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI) };
};

const lngLat = (x: number, y: number) => ({
  lng: x * 360 - 180,
  lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
});

/** Where the camera ends when a zoom keeps `around` in place on screen (double tap, pinch fling). */
export function zoomAroundCenter(
  center: { lng: number; lat: number },
  around: { lng: number; lat: number },
  fromZoom: number,
  toZoom: number,
) {
  const from = unit(center.lng, center.lat);
  const pivot = unit(around.lng, around.lat);
  const scale = 2 ** (fromZoom - toZoom);
  return lngLat(pivot.x + (from.x - pivot.x) * scale, pivot.y + (from.y - pivot.y) * scale);
}

/** The tiles of one zoom that cover the view grown by `margin` pixels on every side, nearest first. */
export function coverTiles(view: CoverView, tileZoom: number, margin: number): TileCoord[] {
  const count = 2 ** tileZoom;
  const tilePx = (WORLD_TILE_PX * 2 ** view.zoom) / count;
  const center = unit(view.lng, view.lat);
  // A rotated map shows a turned rectangle: cover the box around it, and
  // turn the screen shift into map directions.
  const angle = ((view.bearing ?? 0) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const shiftX = view.shiftX ?? 0;
  const shiftY = view.shiftY ?? 0;
  const cx = center.x * count - (shiftX * cos - shiftY * sin) / tilePx;
  const cy = center.y * count - (shiftX * sin + shiftY * cos) / tilePx;
  const width = view.width / 2 + margin;
  const height = view.height / 2 + margin;
  const halfX = (width * Math.abs(cos) + height * Math.abs(sin)) / tilePx;
  const halfY = (width * Math.abs(sin) + height * Math.abs(cos)) / tilePx;
  const tiles: (TileCoord & { distance: number })[] = [];
  const minY = Math.max(0, Math.floor(cy - halfY));
  const maxY = Math.min(count - 1, Math.floor(cy + halfY));
  const minX = Math.floor(cx - halfX);
  const maxX = Math.min(minX + count - 1, Math.floor(cx + halfX));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      tiles.push({ z: tileZoom, x: ((x % count) + count) % count, y, distance });
    }
  }
  return tiles
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_TILES)
    .map(({ z, x, y }) => ({ z, x, y }));
}

/** The URL maplibre asks for: it spreads tiles over the hosts by x + y and flips y for TMS. */
export const tileUrl = (templates: string[], { z, x, y }: TileCoord, scheme?: string) => {
  const template = templates[(x + y) % templates.length];
  if (!template) return null;
  const row = scheme === "tms" ? 2 ** z - y - 1 : y;
  const url = template.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(row));
  return url.includes("{") ? null : url;
};
