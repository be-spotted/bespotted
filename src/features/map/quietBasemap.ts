import { levelStartZoom } from "./mapLevels";

// Only the parts of a style layer this reads, so the web's maplibre-gl style
// and the app's style-spec style both fit.
type Layer = {
  id: string;
  type: string;
  "source-layer"?: string;
  minzoom?: number;
  maxzoom?: number;
  filter?: unknown;
  metadata?: unknown;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
};
type Style = { layers: readonly object[] };

// Nothing on the base map may pass for app content or repeat it
// (docs/UI_GUIDELINES.md "Map language"): no region or country names, no
// lavender dots on cafes and bars, and at the country level the cities only
// as faint background text in their own language, under the city squares.
// Runs once per style, before the map draws it.
const COUNTRY_LEVEL_END = levelStartZoom("areas");
const NEUTRAL_PLACE_LABEL = "#8D91AA";
const FAINT_CITY_OPACITY = 0.35;
const LARGE_CITY_RANK = 3;

/** Marks the base map's city name layers; useBasemapCityNames hides the cities that have a square. */
export const CITY_LABEL_FILTER = "bespotted:cityFilter";

// Before the areas level only the large cities, and only faintly.
const farCityOpacity = ["case", ["<=", ["get", "rank"], LARGE_CITY_RANK], FAINT_CITY_OPACITY, 0];

const isCityLayer = (id: string) => /city/.test(id);

// At campus zoom the base map's shop and food names compete with the posts:
// below the closest zoom every point of interest is quieter, shops and food
// leave until 16.5, and the university keeps its name at full strength.
// OpenMapTiles files bookshops under the library class and Wroclaw's dwarf
// statues as artwork, so those subclasses wait with the shops.
const POI_FULL_ZOOM = 17;
const SHOP_FOOD_ZOOM = 16.5;
const QUIET_POI_OPACITY = 0.6;
const SHOP_FOOD_CLASSES = [
  "shop", "grocery", "clothing_store", "restaurant", "fast_food", "cafe", "bar", "beer", "ice_cream", "bakery",
  "alcohol_shop", "convenience", "hairdresser", "jewelry", "mobile_phone", "car",
];
const LATER_SUBCLASSES = ["books", "artwork"];
const KEPT_POI_CLASSES = ["college", "school", "library"];
const byClass = (shopFood: number, other: number) => [
  "case",
  ["in", ["get", "subclass"], ["literal", LATER_SUBCLASSES]],
  shopFood,
  ["in", ["get", "class"], ["literal", KEPT_POI_CLASSES]],
  1,
  ["in", ["get", "class"], ["literal", SHOP_FOOD_CLASSES]],
  shopFood,
  other,
];
// A zoom expression must be the top-level step, so the class is decided inside each stop.
const quietPoiOpacity = [
  "step",
  ["zoom"],
  byClass(0, QUIET_POI_OPACITY),
  SHOP_FOOD_ZOOM,
  byClass(QUIET_POI_OPACITY, QUIET_POI_OPACITY),
  POI_FULL_ZOOM,
  1,
];
// Road numbers help only while finding a region: they end before the hubs level.
const ROAD_SHIELD_MAX_ZOOM = levelStartZoom("hubs");

export type QuietOptions = {
  // The app cannot change a base map layer's filter without loading the style
  // again, so it cannot hide only the cities that have a square: there the base
  // map names cities from the areas level, and before it the app draws them in
  // layers of its own (farCityLayers).
  cityNamesBeforeAreas: boolean;
};

export function quietBasemap<S extends Style>(style: S, options: QuietOptions = { cityNamesBeforeAreas: true }): S {
  const layers: Layer[] = [];
  for (const source of style.layers as Layer[]) {
    if (source.id === "meetup_poi_dot") continue;
    const layer = { ...source };
    if (layer.type === "symbol" && layer["source-layer"] === "place") {
      if (/state|country/.test(layer.id)) {
        layer.layout = { ...layer.layout, visibility: "none" };
      } else if (isCityLayer(layer.id)) {
        layer.layout = { ...layer.layout, "text-field": ["get", "name"] };
        layer.paint = {
          ...layer.paint,
          "text-color": NEUTRAL_PLACE_LABEL,
          "text-opacity": ["step", ["zoom"], farCityOpacity, COUNTRY_LEVEL_END, 1],
        };
        if (!options.cityNamesBeforeAreas) layer.minzoom = Math.max(layer.minzoom ?? 0, COUNTRY_LEVEL_END);
        layer.metadata = { ...(layer.metadata as Record<string, unknown> | undefined), [CITY_LABEL_FILTER]: layer.filter ?? null };
      } else if (/town/.test(layer.id)) {
        layer.minzoom = Math.max(layer.minzoom ?? 0, COUNTRY_LEVEL_END);
      }
    }
    if (layer.type === "symbol" && layer["source-layer"] === "poi") {
      layer.paint = { ...layer.paint, "text-opacity": quietPoiOpacity, "icon-opacity": quietPoiOpacity };
      // The light style draws stops in a saturated blue; the name turns grey.
      if (/transit/.test(layer.id)) layer.paint = { ...layer.paint, "text-color": NEUTRAL_PLACE_LABEL };
    }
    if (layer.type === "symbol" && /shield/.test(layer.id)) {
      layer.maxzoom = Math.min(layer.maxzoom ?? ROAD_SHIELD_MAX_ZOOM, ROAD_SHIELD_MAX_ZOOM);
    }
    if (layer.id.startsWith("meetup_poi_label")) {
      const color = layer.paint?.["text-color"];
      if (Array.isArray(color)) layer.paint = { ...layer.paint, "text-color": [...color.slice(0, -1), NEUTRAL_PLACE_LABEL] };
    }
    layers.push(layer);
  }
  return { ...style, layers };
}

export type FarCityLayer = {
  id: string;
  source: string;
  sourceLayer: string;
  // The base map's layer it stands in for and is drawn over.
  base: string;
  maxzoom: number;
  // null: the base layer has no filter.
  filter: unknown;
  layout: Record<string, unknown>;
  paint: Record<string, unknown>;
};

/** The faint city names of a quiet style that names no city before the areas level. */
export function farCityLayers(style: Style): FarCityLayer[] {
  const far: FarCityLayer[] = [];
  for (const layer of style.layers as (Layer & { source?: string })[]) {
    const metadata = layer.metadata as Record<string, unknown> | undefined;
    if (!metadata || !(CITY_LABEL_FILTER in metadata) || !layer.source) continue;
    far.push({
      id: `bespotted-far-${layer.id}`,
      source: layer.source,
      sourceLayer: "place",
      base: layer.id,
      maxzoom: Math.min(layer.maxzoom ?? COUNTRY_LEVEL_END, COUNTRY_LEVEL_END),
      filter: metadata[CITY_LABEL_FILTER],
      layout: layer.layout ?? {},
      paint: { ...layer.paint, "text-opacity": farCityOpacity },
    });
  }
  return far;
}

/** The city layer's filter without the cities in `hidden`. */
export function cityLabelFilter<F>(base: F | null, hidden: readonly string[]): F | null {
  if (!hidden.length) return base;
  const list = ["literal", [...hidden]];
  const shown = ["!", ["any", ["in", ["get", "name"], list], ["in", ["get", "name:pl"], list]]];
  return (base ? ["all", base, shown] : shown) as F;
}
