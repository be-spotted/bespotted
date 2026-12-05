// A post on a phone can be pulled down by the finger, back into what it was
// opened from, docs/UI_GUIDELINES.md "Motion and feedback". The numbers live
// here for the web and the app, like sheetGrowMotion.ts.
export const sheetPullMotion = {
  // The finger's way before the pull is taken as one, and not a scroll.
  slopPx: 8,
  // Down must lead sideways by this much, so a photo row still swipes.
  downRatio: 1.5,
  // The pull that takes the screen all the way back is never shorter.
  minReachPx: 160,
  // Let go this far down, counting where the finger's speed would carry it
  // in projectS seconds, the screen goes back; the nearer of the two counts.
  closeShare: 0.4,
  closePx: 140,
  projectS: 0.15,
  // Let go sooner, it comes back whole.
  settleMs: 200,
  // The way back from a pull is shorter by the share already pulled.
  minBackMs: 140,
} as const;
