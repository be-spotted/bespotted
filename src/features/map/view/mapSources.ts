// The attribution OpenFreeMap sends with its tiles (its TileJSON), which the
// web's map control shows as it comes. Both map styles and their fallbacks use
// these tiles.
export type SourcesPart = { text: string; url?: string };

export const MAP_SOURCES: readonly SourcesPart[] = [
  { text: "OpenFreeMap", url: "https://openfreemap.org" },
  { text: " " },
  { text: "© OpenMapTiles", url: "https://www.openmaptiles.org/" },
  { text: " Data from " },
  { text: "OpenStreetMap", url: "https://www.openstreetmap.org/copyright" },
];
