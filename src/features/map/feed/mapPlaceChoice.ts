// Counts the times the person picked a new place for the map on purpose: a
// searched place, a post or a hub from search, "show on map", a feed name.
// The card row compares it when the map state comes back (rowReturn): a new
// pick wins over the map state the row remembers
// (webapp/src/features/map/controller/useMapPlaceChoice.ts).
let token = 0;

export const mapPlaceChoice = {
  chose: () => {
    token += 1;
  },
  token: () => token,
};
