// A meetup that is running now breathes, docs/UI_GUIDELINES.md "Motion and
// feedback": a thin ring around its pin swells and settles, slowly. The one
// looping motion that is not a loading indicator. The numbers live here for
// the web and the app, like pressMotion.ts.
export const pinBreathMotion = {
  // One way, out or back; a whole breath is twice this.
  halfMs: 1700,
  fromScale: 1.06,
  toScale: 1.2,
  restOpacity: 0.15,
  peakOpacity: 0.55,
  widthPx: 2,
  // More rings than this at once would be noise, not a signal.
  maxPins: 12,
} as const;
