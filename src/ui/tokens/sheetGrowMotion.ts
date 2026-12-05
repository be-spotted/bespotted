// A phone screen grows out of what was tapped and shrinks back into it,
// docs/UI_GUIDELINES.md "Motion and feedback": it opens as a window that
// starts on the control and reaches its full size. No spring: the screen is
// content arriving. The numbers live here for the web and the app, like
// pressMotion.ts.
export const sheetGrowMotion = {
  ms: 320,
  backMs: 240,
  fadeMs: 100,
  // How long after the tap a screen still counts as opened from it.
  claimMs: 1000,
  // A tap on the map, not on a control, grows from a circle this wide.
  pointPx: 48,
  // How long after Back a screen that comes again only appears.
  backWindowMs: 400,
} as const;
