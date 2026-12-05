export type MapSpinnerState = {
  loading: boolean;
  displayedSpots: readonly unknown[];
  fullScreenOpen: boolean;
  wide: boolean;
  feedSheetLevel: string;
};

// One loader at a time. Wide, the feed panel shows skeleton rows, so the map
// shows none. A phone in the map state has no rows to shape, so the map spins.
export function isMapSpinnerVisible(state: MapSpinnerState) {
  return (
    state.loading &&
    state.displayedSpots.length === 0 &&
    !state.fullScreenOpen &&
    !state.wide &&
    (state.feedSheetLevel === "peek" || state.feedSheetLevel === "hidden")
  );
}
