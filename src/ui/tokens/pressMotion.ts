// The press response, docs/UI_GUIDELINES.md "Motion and feedback": a control
// that reads as an object gives way under the finger and comes back on a
// spring. The numbers live here for the web and the app, like spotPin.ts; the
// web turns the spring into a CSS curve (webapp/src/lib/springEasing.ts).
export const pressMotion = {
  scale: 0.96,
  inMs: 90,
  // Under-damped on purpose: the release passes its size by about 1% once.
  spring: { stiffness: 420, damping: 17, mass: 1 },
  settleMs: 480,
  // A finger that lands on a control to scroll must not make it flinch: the
  // press waits this long, and a move past the slop first calls it off.
  touchDelayMs: 60,
  touchSlopPx: 6,
} as const;
