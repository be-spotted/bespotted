// Which map places may form a place hub: where people meet or spend time
// together. Narrower than the labels the map shows, so a monument or a
// playground keeps its name on the map but never gathers spots.
// OpenMapTiles `poi` classes: https://openmaptiles.org/schema/#poi
export const PLACE_HUB_POI_CLASSES = [
  "park",
  "garden",
  "sports",
  "stadium",
  "swimming",
  "zoo",
  "cafe",
  "bar",
  "beer",
  "restaurant",
  "fast_food",
  "ice_cream",
  "library",
  "cinema",
  "theatre",
  "art_gallery",
  "museum",
  "castle",
  "school",
  "college",
];

// The `shop` and `grocery` classes hold every kiosk and boutique, so only the
// big shops people meet at count.
export const PLACE_HUB_POI_SUBCLASSES = ["mall", "supermarket"];

// Kept classes also hold things nobody meets at: `art_gallery` has statues and
// murals (`artwork`) and art supply shops (`art`), `library` has bookshops,
// `school` has kindergartens, `castle` has ruins and `park` has grills.
const EXCLUDED_SUBCLASSES = ["artwork", "art", "books", "kindergarten", "ruins", "bbq"];

export const isPlaceHubPoi = (placeClass: string, subclass: string) =>
  !EXCLUDED_SUBCLASSES.includes(subclass) &&
  (PLACE_HUB_POI_CLASSES.includes(placeClass) || PLACE_HUB_POI_SUBCLASSES.includes(subclass));

// The same rule as a MapLibre filter, for reading features from map tiles.
export const PLACE_HUB_POI_FILTER = [
  "all",
  ["match", ["get", "subclass"], EXCLUDED_SUBCLASSES, false, true],
  [
    "any",
    ["match", ["get", "class"], PLACE_HUB_POI_CLASSES, true, false],
    ["match", ["get", "subclass"], PLACE_HUB_POI_SUBCLASSES, true, false],
  ],
];
