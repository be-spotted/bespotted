const FLING_VELOCITY = 650;

// The phone feed has two states: the map with one post card under it, and the
// list over the whole screen.
export type FeedLevel = "peek" | "full";
export const FEED_LEVELS: readonly FeedLevel[] = ["peek", "full"];

// The map state's sheet: the feed names' line and the card row, over the
// bottom safe area. The list covers the whole window.
export const FEED_PEEK_HEIGHT = 170;

// The text inside a card (author line, two caption lines, footer) at font
// scale 1. Larger system text grows the card row by its growth, so the card
// never clips its text (device test F13).
const CARD_TEXT_HEIGHT = 76;

export const peekGrowthForFontScale = (fontScale: number) => Math.ceil(CARD_TEXT_HEIGHT * Math.max(0, fontScale - 1));

export const phoneFeedStops = (windowHeight: number, bottomInset: number, fontScale = 1): Record<FeedLevel, number> => ({
  peek: Math.min(windowHeight, FEED_PEEK_HEIGHT + peekGrowthForFontScale(fontScale) + bottomInset),
  full: windowHeight,
});

// Where a dragged bottom sheet comes to rest. `levels` go from the lowest stop
// to the highest: a fling moves one stop past the release height, a slow
// release snaps to the nearest stop.
export function settleSheetLevel<Level extends string>(
  height: number,
  velocityY: number,
  points: Record<Level, number>,
  levels: readonly Level[],
): Level {
  // The app settles its sheet on the UI thread (Reanimated); the web ignores this.
  "worklet";
  if (velocityY < -FLING_VELOCITY) {
    return levels.find((level) => height < points[level]) ?? levels[levels.length - 1];
  }
  if (velocityY > FLING_VELOCITY) {
    return [...levels].reverse().find((level) => height > points[level]) ?? levels[0];
  }
  return levels.reduce((best, level) =>
    Math.abs(points[level] - height) < Math.abs(points[best] - height) ? level : best,
  );
}

// Camera offset that puts a point in the middle of the map left visible above
// a bottom sheet of this height.
export const offsetAboveSheet = (sheetHeight: number): [number, number] => [0, -sheetHeight / 2];
