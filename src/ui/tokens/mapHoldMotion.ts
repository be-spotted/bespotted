// A finger held on the map starts a new post at that place,
// docs/UI_GUIDELINES.md "Map language": after a short wait the new post's pin
// grows under the finger while a ring closes around it. The numbers live here
// for the web and the app.
export const mapHoldMotion = {
  // A tap or the start of a pan shows nothing.
  waitMs: 120,
  // The pin grows and the ring closes for this long; then the post starts.
  holdMs: 430,
  // A finger that moves this far is panning the map.
  slopPx: 10,
  ringPx: 56,
  // Let go early, the pin goes back into the map.
  backMs: 140,
  // Held to the end, the pin answers once: a little over its size and back.
  settle: { fromScale: 1.14, spring: { stiffness: 380, damping: 19.5, mass: 1 }, ms: 480 },
  // The pin waits this long for the composer's own pin to take its place.
  handOverMs: 600,
  // The finger coming up after a hold is not a tap on the map.
  quietMs: 700,
} as const;
