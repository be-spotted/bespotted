// The phone card row under the finger, between two of its cards: `share` is
// how far it is from the left one (0) to the right one (1). The open pin and
// the pin of the card coming in follow it, so the pins change size with the
// cards instead of after them. The web reads it per scroll event, the app on
// the UI thread (a worklet).
export type CardSwipe = { leftId: string; rightId: string; share: number };

// A card and where the row rests with it in view.
export type RowStop = { id: string; left: number };

export function swipeBetween(stops: readonly RowStop[], scrollLeft: number): CardSwipe | null {
  "worklet";
  for (let index = 0; index + 1 < stops.length; index += 1) {
    const left = stops[index];
    const right = stops[index + 1];
    if (scrollLeft < left.left) return null;
    // The last cards share one stop, the end of the row: nothing to follow.
    if (scrollLeft > right.left || right.left - left.left < 1) continue;
    return { leftId: left.id, rightId: right.id, share: (scrollLeft - left.left) / (right.left - left.left) };
  }
  return null;
}
