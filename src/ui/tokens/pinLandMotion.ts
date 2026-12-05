// A post just published lands on the map, docs/UI_GUIDELINES.md "Motion and
// feedback": its pin falls onto its place, gives way once and draws its time
// ring. The numbers live here for the web and the app, like pressMotion.ts.
export const pinLandMotion = {
  dropPx: 56,
  dropMs: 240,
  fadeMs: 90,
  // The pin gives way at its tip: wider and lower for a moment.
  squash: { x: 1.07, y: 0.88 },
  squashMs: 70,
  // Under-damped on purpose: the pin passes its height by about 2% once.
  spring: { stiffness: 380, damping: 19.5, mass: 1 },
  settleMs: 480,
  // The ring starts as the pin touches the map.
  ringMs: 620,
  ripple: { sizePx: 56, ms: 560, opacity: 0.7 },
  // How long a landing waits for its pin to be on the map. Past it the pin
  // only appears.
  waitMs: 4000,
} as const;
