import type { MapThemeTone } from "./mapTheme";

// Paint values by hosted layer id. A value replaces the hosted one; null
// drops it (a dash pattern, for example).
export type MapStylePaintOverrides = Record<string, Record<string, unknown>>;

const each = (ids: string[], paint: Record<string, unknown>): MapStylePaintOverrides =>
  Object.fromEntries(ids.map((id) => [id, paint]));

const prefixed = (names: string[]) =>
  names.flatMap((name) => [`road_${name}`, `bridge_${name}`, `tunnel_${name}`]);

// The hosted styles draw footpaths as wide dashes, which read as rows of
// dots between the buildings. A path is one thin solid line in every tone.
const PATH_WIDTH = ["interpolate", ["exponential", 1.2], ["zoom"], 14, 0.6, 20, 5];
const solidPath = (color: string) => ({ "line-color": color, "line-dasharray": null, "line-width": PATH_WIDTH });

// The hosted OpenFreeMap dark style renders parks and buildings as
// near-identical greys. Each dark tone repaints it in steps that stay apart:
// ground, then buildings one step lighter, then streets, then main roads.
// "dark" is the navy theme, "oled" the true-black one.
type DarkSteps = {
  ground: string;
  groundQuiet: string;
  building: string;
  buildingLine: string;
  water: string;
  waterLabel: string;
  park: string;
  wood: string;
  path: string;
  street: string;
  mainRoad: string;
  casing: string;
  runway: string;
  rail: string;
  railMinor: string;
  railGap: string;
  boundary: string;
  roadLabel: string;
  placeLabel: string;
  halo: string;
};

const darkTone = (c: DarkSteps): MapStylePaintOverrides => ({
  background: { "background-color": c.ground },
  water: { "fill-color": c.water },
  waterway: { "line-color": c.water },
  water_name: { "text-color": c.waterLabel, "text-halo-color": c.halo },
  landuse_park: { "fill-color": c.park },
  landcover_wood: { "fill-color": c.wood },
  landuse_residential: { "fill-color": c.groundQuiet },
  building: { "fill-color": c.building, "fill-outline-color": c.buildingLine },
  landcover_glacier: { "fill-color": c.groundQuiet },
  landcover_ice_shelf: { "fill-color": c.groundQuiet },
  highway_path: solidPath(c.path),
  // The far zooms draw the road net one step quieter than the streets.
  ...each(["highway_major_subtle", "highway_motorway_subtle"], { "line-color": c.path }),
  ...each(["highway_minor", "aeroway-taxiway"], { "line-color": c.street }),
  ...each(["highway_major_inner", "highway_motorway_inner"], { "line-color": c.mainRoad }),
  ...each(["highway_major_casing", "highway_motorway_casing", "aeroway-runway-casing"], {
    "line-color": c.casing,
  }),
  "aeroway-runway": { "line-color": c.runway },
  "aeroway-area": { "fill-color": c.building },
  ...each(["railway", "railway_transit"], { "line-color": c.rail }),
  railway_minor: { "line-color": c.railMinor },
  ...each(["railway_transit_dashline", "railway_dashline", "railway_minor_dashline"], {
    "line-color": c.railGap,
  }),
  road_pier: { "line-color": c.building },
  road_area_pier: { "fill-color": c.building },
  ...each(["boundary_state", "boundary_country_z0-4", "boundary_country_z5-"], { "line-color": c.boundary }),
  highway_name_other: { "text-color": c.roadLabel, "text-halo-color": c.halo },
  highway_name_motorway: { "text-color": c.roadLabel },
  ...each(
    [
      "place_other",
      "place_suburb",
      "place_village",
      "place_town",
      "place_city",
      "place_city_large",
      "place_state",
      "place_country_other",
      "place_country_minor",
      "place_country_major",
    ],
    { "text-color": c.placeLabel },
  ),
});

const darkOverrides = darkTone({
  ground: "#191D30",
  groundQuiet: "#1C2135",
  building: "#252B45",
  buildingLine: "#333A5A",
  water: "#1C3A60",
  waterLabel: "#8B9BC6",
  park: "#1F4A38",
  wood: "#1D4333",
  path: "#30385A",
  street: "#3C4469",
  mainRoad: "#515B88",
  casing: "#12162A",
  runway: "#4A527A",
  rail: "#2E3554",
  railMinor: "#2A3150",
  railGap: "#191D30",
  boundary: "#3A4268",
  roadLabel: "#B9C0DC",
  placeLabel: "#CBD0E7",
  halo: "#12162A",
});

const oledOverrides = darkTone({
  ground: "#000000",
  groundQuiet: "#0C0F1A",
  building: "#0D0F1A",
  buildingLine: "#1A1E2E",
  water: "#16283D",
  waterLabel: "#6E7696",
  park: "#143222",
  wood: "#143021",
  path: "#232A44",
  street: "#232A44",
  mainRoad: "#3B4467",
  casing: "#06080F",
  runway: "#343C5C",
  rail: "#1D2438",
  railMinor: "#1A2030",
  railGap: "#0D1019",
  boundary: "#1F263E",
  roadLabel: "#B3BAD6",
  placeLabel: "#C8CDE6",
  halo: "#000000",
});

// National parks and protected areas (the `park` layer) are a wash for the
// far zooms. A whole old town can be one, so it ends before the streets
// show; city parks are `landcover` grass and wood.
const farOnly = (opacity: number) => ["interpolate", ["linear"], ["zoom"], 9, opacity, 12, 0];

// The hosted Liberty style paints roads yellow and orange and water a
// saturated blue, which clashes with the purple brand. These overrides keep
// its layout and tone it toward lavender-grey: white streets with quiet
// casings, calm blue water and clear soft greens. The ground stays a clear
// step darker than the streets, or the street net fades into it.
const lightOverrides: MapStylePaintOverrides = {
  background: { "background-color": "#E8E5F1" },
  landuse_residential: { "fill-color": "#E6E3EF" },
  building: { "fill-color": "#D5CFE5", "fill-outline-color": "#BAB2D3" },
  // Squares and pedestrian zones: the hosted pattern is a grey texture.
  road_area_pattern: { "fill-color": "#F6F4FB" },
  aeroway_fill: { "fill-color": "#DFDCEA" },
  aeroway_runway: { "line-color": "#F7F6FB" },
  aeroway_taxiway: { "line-color": "#F7F6FB" },
  water: { "fill-color": "#B5CAEC" },
  ...each(["waterway_tunnel", "waterway_river", "waterway_other"], { "line-color": "#B5CAEC" }),
  waterway_line_label: { "text-color": "#46527A" },
  water_name_point_label: { "text-color": "#46527A" },
  water_name_line_label: { "text-color": "#46527A" },
  park: { "fill-color": "#D6E6D6", "fill-outline-color": "#B9D3BE", "fill-opacity": farOnly(0.7) },
  park_outline: { "line-color": "#DDEADD", "line-opacity": farOnly(1) },
  landcover_wood: { "fill-color": "#BBDCC4", "fill-opacity": 0.75 },
  landcover_grass: { "fill-color": "#C8E5CF", "fill-opacity": 0.9 },
  landcover_sand: { "fill-color": "#EEEBDF" },
  landuse_pitch: { "fill-color": "#D3E8D6" },
  landuse_track: { "fill-color": "#D3E8D6" },
  landuse_cemetery: { "fill-color": "#D5E1D3" },
  landuse_hospital: { "fill-color": "#EFE2EC" },
  landuse_school: { "fill-color": "#E1DCEE" },
  ...each(
    prefixed([
      "motorway_link_casing",
      "link_casing",
      "secondary_tertiary_casing",
      "trunk_primary_casing",
      "motorway_casing",
    ]),
    { "line-color": "#ABA3C6" },
  ),
  ...each(prefixed(["service_track_casing", "minor_casing", "street_casing"]), { "line-color": "#C0BAD4" }),
  bridge_path_pedestrian_casing: {
    "line-color": "#C0BAD4",
    "line-width": ["interpolate", ["exponential", 1.2], ["zoom"], 14, 1.2, 20, 8],
  },
  ...each(prefixed(["path_pedestrian"]), solidPath("#FFFFFF")),
  ...each(prefixed(["link", "secondary_tertiary", "trunk_primary", "service_track", "minor", "street"]), {
    "line-color": "#FFFFFF",
  }),
  ...each(prefixed(["motorway", "motorway_link"]), { "line-color": "#DDD2F4" }),
  ...each(prefixed(["major_rail", "major_rail_hatching", "transit_rail"]), { "line-color": "#ADA8C0" }),
  // Tram track ticks and one-way arrows are for driving, not for meeting.
  ...each(prefixed(["transit_rail_hatching"]), { "line-opacity": 0 }),
  ...each(["road_one_way_arrow", "road_one_way_arrow_opposite"], { "icon-opacity": 0 }),
  "highway-name-path": { "text-color": "#6B6880", "text-halo-color": "#E8E5F1" },
  "highway-name-minor": { "text-color": "#4F4C63" },
  "highway-name-major": { "text-color": "#4F4C63" },
};

export const mapStyleOverridesForTone = (tone: MapThemeTone): MapStylePaintOverrides =>
  tone === "dark" ? darkOverrides : tone === "oled" ? oledOverrides : lightOverrides;

export type MeetupPalette = { green: string; greenLabel: string; placeLabel: string; halo: string };

// Places stay readable but sit one step behind spots and clusters, which are
// the content of the map.
export const meetupPalettes: Record<"dark" | "oled", MeetupPalette> = {
  dark: { green: "#1F4A38", greenLabel: "#7DB894", placeLabel: "#AFA2D6", halo: "#12162A" },
  oled: { green: "#143222", greenLabel: "#6AA683", placeLabel: "#9789C8", halo: "#000000" },
};
