import type { StyleSpecification } from "maplibre-gl";

// The hosted style is kept in localStorage so the next visit can draw the map
// with no request before the first tile. It is stored untuned: tuning runs on
// read, so a deploy that changes the tuning needs no cache reset.
const STORE_PREFIX = "bespotted.mapStyle.v1:";
// The tile index the style last pointed at, for boot-theme.js to start
// before the app bundle runs. OpenFreeMap moves it (planet, backup_planet).
const TILE_INDEX_KEY = "bespotted.mapTileIndex.v1";
// Latin and Latin Extended-A: every Polish and English label.
const LATIN_GLYPH_RANGES = ["0-255", "256-511"];
// A stalled connection would keep a first visit's map empty for good: past
// this the style counts as failed and the next source is tried. A map already
// drawn from its stored style waits, so a slow phone keeps its provider. A
// TileJSON that stalls is left for maplibre to load itself.
const STYLE_TIMEOUT_MS = 15_000;
const TILE_JSON_TIMEOUT_MS = 8_000;

type TileJson = {
  tiles?: unknown;
  minzoom?: number;
  maxzoom?: number;
  bounds?: [number, number, number, number];
  attribution?: string;
};

const isStyle = (value: unknown): value is StyleSpecification =>
  !!value &&
  Array.isArray((value as StyleSpecification).layers) &&
  (value as StyleSpecification).layers.length > 0;

export function readStoredMapStyle(providerId: string): StyleSpecification | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORE_PREFIX + providerId) ?? "null");
    return isStyle(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function storeMapStyle(providerId: string, style: StyleSpecification) {
  try {
    window.localStorage.setItem(STORE_PREFIX + providerId, JSON.stringify(style));
  } catch {
    // Storage is full or blocked: the style is fetched again next time.
  }
}

// AbortSignal.timeout is missing before Safari 16.
const fetchWithin = async (url: string, ms: number | null) => {
  const controller = new AbortController();
  const timer = ms === null ? 0 : window.setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return { response, body: response.ok ? ((await response.json()) as unknown) : null };
  } finally {
    window.clearTimeout(timer);
  }
};

// A vector source that points at a TileJSON costs one more request before the
// first tile. Copy the tile URLs into the style instead.
async function inlineTileJson(style: StyleSpecification) {
  await Promise.all(
    Object.entries(style.sources ?? {}).map(async ([id, source]) => {
      if (source.type !== "vector" || !source.url) return;
      try {
        window.localStorage.setItem(TILE_INDEX_KEY, source.url);
      } catch {
        // Storage is blocked: boot-theme.js starts its default.
      }
      try {
        const { response, body } = await fetchWithin(source.url, TILE_JSON_TIMEOUT_MS);
        if (!response.ok) return;
        const tileJson = body as TileJson;
        const tiles = tileJson.tiles;
        if (!Array.isArray(tiles) || !tiles.length || !tiles.every((tile) => typeof tile === "string")) return;
        style.sources[id] = {
          type: "vector",
          tiles,
          ...(typeof tileJson.minzoom === "number" ? { minzoom: tileJson.minzoom } : {}),
          ...(typeof tileJson.maxzoom === "number" ? { maxzoom: tileJson.maxzoom } : {}),
          ...(Array.isArray(tileJson.bounds) ? { bounds: tileJson.bounds } : {}),
          ...(typeof tileJson.attribution === "string" ? { attribution: tileJson.attribution } : {}),
        };
      } catch {
        // The source keeps its TileJSON URL and maplibre loads it itself.
      }
    }),
  );
}

// maplibre asks for the label font only once the first tile is parsed, one
// more round trip before the map is complete. Start the font most labels use
// with the tiles; maplibre then finds it in the HTTP cache.
function warmLabelFont(style: StyleSpecification) {
  if (typeof style.glyphs !== "string") return;
  const uses = new Map<string, number>();
  for (const layer of style.layers) {
    const font = layer.type === "symbol" ? layer.layout?.["text-font"] : undefined;
    if (!Array.isArray(font) || !font.every((name) => typeof name === "string")) continue;
    const stack = font.join(",");
    uses.set(stack, (uses.get(stack) ?? 0) + 1);
  }
  const stack = [...uses].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!stack) return;
  for (const range of LATIN_GLYPH_RANGES) {
    const url = style.glyphs.replace("{fontstack}", stack).replace("{range}", range);
    void fetch(url).catch(() => undefined);
  }
}

export async function fetchMapStyle(url: string, { patient = false } = {}): Promise<StyleSpecification | null> {
  try {
    const { response, body: style } = await fetchWithin(url, patient ? null : STYLE_TIMEOUT_MS);
    if (!response.ok || !isStyle(style)) return null;
    warmLabelFont(style);
    await inlineTileJson(style);
    return style;
  } catch {
    return null;
  }
}
