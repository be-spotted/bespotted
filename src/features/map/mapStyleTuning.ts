import type { StyleSpecification } from "@maplibre/maplibre-react-native";

import type { AppLanguage } from "../../app/types";
import { mapStyleOverridesForTone, meetupPalettes, type MeetupPalette } from "./mapStylePalette";
import type { MapThemeTone } from "./mapTheme";

export { mapStyleOverridesForTone };

// Bespotted is about meeting people nearby, so the map favours the places
// where that happens (green areas, cafes, bars, culture, sport) over shops,
// offices and services. OpenMapTiles `poi` classes:
// https://openmaptiles.org/schema/#poi
export const MEETUP_POI_CLASSES = [
  "park",
  "garden",
  "playground",
  "pitch",
  "sports",
  "stadium",
  "swimming",
  "cafe",
  "bar",
  "beer",
  "restaurant",
  "fast_food",
  "ice_cream",
  "library",
  "cinema",
  "theatre",
  "music",
  "art_gallery",
  "museum",
  "attraction",
  "castle",
  "monument",
  "zoo",
];

export const GREEN_POI_CLASSES = [
  "park",
  "garden",
  "playground",
  "pitch",
  "sports",
  "stadium",
  "swimming",
  "zoo",
];

const LEISURE_LANDUSE_CLASSES = ["pitch", "playground", "garden", "stadium"];

type Layer = StyleSpecification["layers"][number];
// Style-spec expression literals are typed as unknown and cast once here.
const asLayer = (layer: Record<string, unknown>) => layer as unknown as Layer;

const PLACE_LABEL_OPACITY = 0.85;

const isMeetupClass = ["match", ["get", "class"], MEETUP_POI_CLASSES, true, false];

const labelFor = (language: AppLanguage) =>
  language === "pl"
    ? ["coalesce", ["get", "name:pl"], ["get", "name"]]
    : ["coalesce", ["get", "name_en"], ["get", "name"]];

const poiLabel = (id: string, rank: unknown[], palette: MeetupPalette, language: AppLanguage): Layer =>
  asLayer({
    id,
    type: "symbol",
    source: "openmaptiles",
    "source-layer": "poi",
    minzoom: 14.5,
    filter: ["all", isMeetupClass, rank],
    layout: {
      "text-field": labelFor(language),
      "text-font": ["Noto Sans Regular"],
      "text-size": 10.5,
      "text-anchor": "top",
      "text-offset": [0, 0.5],
      "text-max-width": 8,
    },
    paint: {
      "text-color": [
        "match",
        ["get", "class"],
        GREEN_POI_CLASSES,
        palette.greenLabel,
        palette.placeLabel,
      ],
      "text-halo-color": palette.halo,
      "text-halo-width": 1.2,
      "text-opacity": PLACE_LABEL_OPACITY,
    },
  });

// The hosted dark style has no POI layers and paints parks like streets, so
// dark tones get green leisure areas and named meetup places added from the
// same vector source.
const darkMeetupLayers = (palette: MeetupPalette, language: AppLanguage): Layer[] => [
  // City parks (leisure=park) live in landcover "grass", not landuse "park".
  asLayer({
    id: "meetup_green_area",
    type: "fill",
    source: "openmaptiles",
    "source-layer": "landcover",
    filter: ["==", ["get", "class"], "grass"],
    paint: { "fill-color": palette.green, "fill-opacity": 0.55 },
  }),
  asLayer({
    id: "meetup_leisure_area",
    type: "fill",
    source: "openmaptiles",
    "source-layer": "landuse",
    filter: ["match", ["get", "class"], LEISURE_LANDUSE_CLASSES, true, false],
    paint: { "fill-color": palette.green, "fill-opacity": 0.65 },
  }),
  asLayer({
    id: "meetup_poi_dot",
    type: "circle",
    source: "openmaptiles",
    "source-layer": "poi",
    minzoom: 14,
    maxzoom: 16,
    filter: isMeetupClass,
    paint: {
      "circle-radius": 2.5,
      "circle-opacity": 0.8,
      "circle-color": [
        "match",
        ["get", "class"],
        GREEN_POI_CLASSES,
        palette.greenLabel,
        palette.placeLabel,
      ],
      "circle-stroke-width": 1,
      "circle-stroke-color": palette.halo,
    },
  }),
  // Three layers by the tile's rank, most important on top, as the hosted
  // Liberty style does (poi_r1, poi_r7, poi_r20): MapLibre places the upper
  // layer first. One layer sorted by `symbol-sort-key` drew 6 frames a second
  // over Wroclaw's old town on a Pixel 9a (about 1500 places per tile).
  poiLabel("meetup_poi_label_r20", [">=", ["get", "rank"], 20], palette, language),
  poiLabel("meetup_poi_label_r7", ["all", [">=", ["get", "rank"], 7], ["<", ["get", "rank"], 20]], palette, language),
  poiLabel("meetup_poi_label", ["<", ["get", "rank"], 7], palette, language),
];

const firstSymbolIndex = (layers: Layer[]) => {
  const index = layers.findIndex((layer) => layer.type === "symbol");
  return index === -1 ? layers.length : index;
};

// Mutates a style copy owned by tuneMapStyle.
function focusMapOnMeetups(
  style: StyleSpecification,
  tone: MapThemeTone,
  language: AppLanguage,
): boolean {
  if (tone === "light") {
    let changed = false;
    for (const layer of style.layers) {
      const poi = layer as Layer & { "source-layer"?: string; filter?: unknown };
      if (poi.type !== "symbol" || poi["source-layer"] !== "poi" || /transit/.test(poi.id)) continue;
      poi.filter = (poi.filter ? ["all", poi.filter, isMeetupClass] : isMeetupClass) as never;
      poi.paint = {
        ...poi.paint,
        "icon-opacity": 0.7,
        "text-opacity": PLACE_LABEL_OPACITY,
      } as never;
      changed = true;
    }
    return changed;
  }
  if (style.layers.some((layer) => layer.id.startsWith("meetup_"))) return false;
  const hasVectorSource = "openmaptiles" in (style.sources ?? {});
  if (!hasVectorSource) return false;
  // Green areas go under buildings and roads; meetup dots and labels go on
  // top, otherwise building fills hide the POIs that sit on them.
  const layers = darkMeetupLayers(meetupPalettes[tone], language);
  const symbols = firstSymbolIndex(style.layers);
  style.layers.splice(symbols, 0, ...layers.filter((layer) => layer.type === "fill"));
  style.layers.push(...layers.filter((layer) => layer.type !== "fill"));
  return true;
}

// The hosted Liberty style raises buildings in 3D from zoom 14. Seen from
// above, their see-through walls are grey slabs beside every block, so the
// flat building layer stays for every zoom instead. Mutates a style copy
// owned by tuneMapStyle.
const RAISED_BUILDINGS = "building-3d";

function flattenBuildings(style: StyleSpecification): boolean {
  const raised = style.layers.findIndex((layer) => layer.id === RAISED_BUILDINGS);
  const flat = style.layers.find((layer) => layer.id === "building");
  if (raised === -1 || !flat) return false;
  style.layers.splice(raised, 1);
  delete flat.maxzoom;
  return true;
}

// The hosted styles label places with `name_en` first, so a Polish UI showed
// "WARSAW". In Polish, prefer `name:pl` and fall back to the local name.
const POLISH_LABEL = ["coalesce", ["get", "name:pl"], ["get", "name"]];

const usesEnglishName = (value: unknown): boolean =>
  Array.isArray(value)
    ? value[0] === "get" && value[1] === "name_en"
      ? true
      : value.some(usesEnglishName)
    : false;

// The hosted dark style gives city and town labels a dot its sprite does not
// have ("circle-11"; the sprite has "circle_11"), so the map drew none and
// warned once per label. Without the icon the labels look as they did.
const MISSING_DOT = "circle-11";
const usesMissingDot = (value: unknown) => JSON.stringify(value ?? null).includes(`"${MISSING_DOT}"`);

export function tuneMapStyle(
  style: StyleSpecification,
  tone: MapThemeTone,
  language: AppLanguage = "en",
): StyleSpecification {
  const overrides = mapStyleOverridesForTone(tone);
  const localizeLabels = language === "pl";
  const tuned = JSON.parse(JSON.stringify(style)) as StyleSpecification;
  let changed = false;
  for (const layer of tuned.layers) {
    const layout = (layer as { layout?: Record<string, unknown> }).layout;
    if (localizeLabels && layout && usesEnglishName(layout["text-field"])) {
      layout["text-field"] = POLISH_LABEL;
      changed = true;
    }
    if (layout && usesMissingDot(layout["icon-image"])) {
      delete layout["icon-image"];
      changed = true;
    }
    const paintOverrides = overrides[layer.id];
    if (!paintOverrides) continue;
    const paint: Record<string, unknown> = { ...layer.paint };
    for (const [key, value] of Object.entries(paintOverrides)) {
      if (value === null) delete paint[key];
      else paint[key] = value;
    }
    // A pattern wins over the color. The hosted dark style also names a wood
    // pattern its sprite does not have, which hides the layer and logs an error.
    if ("fill-color" in paintOverrides) delete paint["fill-pattern"];
    layer.paint = paint as never;
    changed = true;
  }
  changed = flattenBuildings(tuned) || changed;
  changed = focusMapOnMeetups(tuned, tone, language) || changed;
  return changed ? tuned : style;
}

export const resolveTuningTone = (
  providerDark: boolean,
  tone: MapThemeTone,
): MapThemeTone => (providerDark ? (tone === "oled" ? "oled" : "dark") : "light");

export async function fetchTunedMapStyle(
  urls: [string, string],
  tone: MapThemeTone,
  language: AppLanguage,
): Promise<StyleSpecification | null> {
  for (const url of urls) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const style = (await response.json()) as StyleSpecification;
      if (!Array.isArray(style.layers) || style.layers.length === 0) continue;
      return tuneMapStyle(style, tone, language);
    } catch {
      continue;
    }
  }
  return null;
}
