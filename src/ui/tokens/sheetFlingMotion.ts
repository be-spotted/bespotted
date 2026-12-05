// The phone feed sheet after a throw, docs/UI_GUIDELINES.md "Motion and
// feedback": it carries the finger's speed to its stop on a spring, and past
// its lowest stop it follows the finger less and less. The numbers live here
// for the web and the app, like pressMotion.ts.
export const sheetFlingMotion = {
  // A release slower than this, in px/s, is not a throw: the sheet eases.
  minVelocity: 300,
  // Lightly under-damped: a thrown sheet passes its stop by a few px, once.
  spring: { stiffness: 420, damping: 35, mass: 1 },
  settleMs: 420,
  passMaxPx: 12,
  // The pull past the lowest stop never reaches `reachPx`.
  rubber: { reachPx: 72, pull: 0.55 },
} as const;
