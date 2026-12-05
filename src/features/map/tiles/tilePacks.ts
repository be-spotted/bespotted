// Which base map tiles the phone keeps on its disk, so the map of the
// person's own surroundings and of Poland draws without the network. The web
// can only warm the browser's cache while the map rests (tilePrefetch.ts); the
// app downloads the whole area once and keeps it.

type Point = [longitude: number, latitude: number];
export type PackBounds = [west: number, south: number, east: number, north: number];

export type KeptPack = { id: string; bounds: PackBounds; metadata: Record<string, unknown> };
export type PackOrder = {
  mapStyle: string;
  bounds: PackBounds;
  minZoom: number;
  maxZoom: number;
  metadata: { kind: PackKind; style: string; tiles: string };
};
export type PackPlan = { remove: string[]; create: PackOrder[]; resume: string[] };

const HOME = "bespotted.home.v1";
const COUNTRY = "bespotted.country.v1";
type PackKind = typeof HOME | typeof COUNTRY;

const KM_PER_DEGREE = 111.32;
// About 9 by 9 km around the person. Measured in Wroclaw on 2026-11-29: 74
// tiles, 6.6 MB, plus 6 MB of fonts and icons that are downloaded once.
const HOME_HALF_KM = 4.5;
// The home area is downloaded again only when the person is this close to its
// edge or outside it.
const HOME_EDGE_KM = 1.5;
// From the zoom where the city's areas show to the last zoom the tiles have.
const HOME_ZOOMS = { minZoom: 10, maxZoom: 14 };
// The zoomed-out "Polska teraz" view: 14 tiles, 2.3 MB.
const POLAND: PackBounds = [14.1, 49.0, 24.2, 54.9];
const COUNTRY_ZOOMS = { minZoom: 5, maxZoom: 6 };

const lngKm = (latitude: number) => KM_PER_DEGREE * Math.cos((latitude * Math.PI) / 180);

export function homeBounds([longitude, latitude]: Point): PackBounds {
  const dLat = HOME_HALF_KM / KM_PER_DEGREE;
  const dLng = HOME_HALF_KM / lngKm(latitude);
  return [longitude - dLng, latitude - dLat, longitude + dLng, latitude + dLat];
}

const wellInside = ([longitude, latitude]: Point, [west, south, east, north]: PackBounds) => {
  const dLat = HOME_EDGE_KM / KM_PER_DEGREE;
  const dLng = HOME_EDGE_KM / lngKm(latitude);
  return longitude - dLng >= west && longitude + dLng <= east && latitude - dLat >= south && latitude + dLat <= north;
};

/**
 * The address the style's vector tiles come from. OpenFreeMap puts the date of
 * its weekly build in it, so tiles kept under an older address are never read
 * again and the packs have to follow it.
 */
export function tilesAddress(style: unknown, tileJson: unknown): string | null {
  const first = (value: unknown) => {
    const tiles = (value as { tiles?: unknown } | null)?.tiles;
    return Array.isArray(tiles) && typeof tiles[0] === "string" ? tiles[0] : null;
  };
  return first(tileJson) ?? first(vectorSource(style));
}

type VectorSource = { type: "vector"; url?: unknown; tiles?: unknown };

function vectorSource(style: unknown): VectorSource | null {
  const sources = (style as { sources?: Record<string, { type?: unknown } | null> } | null)?.sources;
  if (!sources || typeof sources !== "object") return null;
  return (Object.values(sources).find((source) => source?.type === "vector") as VectorSource | undefined) ?? null;
}

/** Where to ask for the tiles' address, or null when the style names it itself. */
export function tileJsonUrl(style: unknown): string | null {
  const url = vectorSource(style)?.url;
  return typeof url === "string" && /^https?:/.test(url) ? url : null;
}

type PlanInput = {
  packs: readonly KeptPack[];
  // Packs whose download did not finish (the app was closed).
  unfinished: ReadonlySet<string>;
  home: Point;
  styleUrl: string;
  tiles: string;
};

/**
 * One home pack and one country pack are kept. A pack of another map style or
 * of last week's tiles is replaced, and the home pack follows the person.
 */
export function planTilePacks({ packs, unfinished, home, styleUrl, tiles }: PlanInput): PackPlan {
  const plan: PackPlan = { remove: [], create: [], resume: [] };
  const current = (pack: KeptPack) => pack.metadata.style === styleUrl && pack.metadata.tiles === tiles;
  const keep = (kind: PackKind, fits: (pack: KeptPack) => boolean, order: () => PackOrder) => {
    const mine = packs.filter((pack) => pack.metadata.kind === kind);
    const kept = mine.find((pack) => current(pack) && fits(pack));
    plan.remove.push(...mine.filter((pack) => pack !== kept).map((pack) => pack.id));
    if (!kept) plan.create.push(order());
    else if (unfinished.has(kept.id)) plan.resume.push(kept.id);
  };
  const metadata = (kind: PackKind) => ({ kind, style: styleUrl, tiles });
  keep(HOME, (pack) => wellInside(home, pack.bounds), () => ({ mapStyle: styleUrl, bounds: homeBounds(home), ...HOME_ZOOMS, metadata: metadata(HOME) }));
  keep(COUNTRY, () => true, () => ({ mapStyle: styleUrl, bounds: POLAND, ...COUNTRY_ZOOMS, metadata: metadata(COUNTRY) }));
  return plan;
}
