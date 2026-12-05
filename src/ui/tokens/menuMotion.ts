// A popup menu grows out of the button that opened it, docs/UI_GUIDELINES.md
// "Motion and feedback": the answer to a tap, on a spring that passes its
// size once by about 2%. The numbers live here for the web and the app, like
// pressMotion.ts.
export const menuMotion = {
  fromScale: 0.6,
  fadeMs: 100,
  spring: { stiffness: 380, damping: 26, mass: 1 },
  settleMs: 420,
} as const;
