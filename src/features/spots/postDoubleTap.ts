// A double tap on a post thanks for it (docs/UI_GUIDELINES.md, "Post row").
// The first tap still does what a tap does: in a feed row it opens the post at
// once. The second tap counts when it lands on the same post soon after and
// close by, in the same place or in the post the row just opened. Both
// clients keep the last tap here; `at` is any millisecond clock, the same one
// for both taps.

// Measured tap to tap, so it holds the second tap's own press as well.
export const DOUBLE_TAP_MS = 350;
// How far apart the two taps of a double tap may land.
export const DOUBLE_TAP_SLOP = 32;

// Where the first tap landed: a feed row, which opens the post at once, or
// the open post itself.
export type TapOrigin = "row" | "post";

export type PostTap = { at: number; x: number; y: number };

type Remembered = PostTap & { spotId: string; origin: TapOrigin };

let last: Remembered | null = null;

export function isSecondTap(spotId: string, tap: PostTap, accept: readonly TapOrigin[]) {
  const previous = last;
  return (
    !!previous &&
    previous.spotId === spotId &&
    accept.includes(previous.origin) &&
    tap.at - previous.at <= DOUBLE_TAP_MS &&
    Math.hypot(tap.x - previous.x, tap.y - previous.y) <= DOUBLE_TAP_SLOP
  );
}

export function rememberTap(spotId: string, origin: TapOrigin, tap: PostTap) {
  last = { spotId, origin, at: tap.at, x: tap.x, y: tap.y };
}

export const forgetTap = () => {
  last = null;
};
