// A thanks given, docs/UI_GUIDELINES.md "Motion and feedback": the heart
// comes in on a spring and lets a few sparks go, once. The numbers live here
// for the web and the app, like pressMotion.ts.
export const thanksMotion = {
  fromScale: 0.6,
  // Under-damped on purpose: the heart passes its size by about 6% once.
  spring: { stiffness: 400, damping: 21, mass: 1 },
  settleMs: 460,
  sparks: { count: 6, sizePx: 4, fromPx: 9, toPx: 21, ms: 420 },
} as const;
