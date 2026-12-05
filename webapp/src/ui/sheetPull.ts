import { sheetPullMotion } from "@shared/ui/tokens/sheetPullMotion";

import { pullOf } from "./sheetGrow";

type Sample = { y: number; at: number };

const TYPING = "textarea, input, select, [contenteditable='true']";

/** Whether a pull let go here goes back: how far it is, and where its speed would carry it. */
export function pullGoesBack(downPx: number, speedPxPerS: number, reachPx: number) {
  const { closeShare, closePx, projectS } = sheetPullMotion;
  return downPx + Math.max(0, speedPxPerS) * projectS > Math.min(reachPx * closeShare, closePx);
}

/** The finger's speed down over its last 80ms, in px per second. */
export function pullSpeed(samples: Sample[]) {
  const last = samples.at(-1);
  if (!last) return 0;
  const first = samples.find((sample) => last.at - sample.at <= 80) ?? last;
  return last.at > first.at ? ((last.y - first.y) / (last.at - first.at)) * 1000 : 0;
}

// A finger that starts at the top of a phone screen and goes down pulls the
// screen back into what it was opened from; let go far or fast enough, it
// goes back (`onBack`), else it comes back whole. A screen scrolled down
// scrolls, a sideways move swipes, and a field keeps its own touches.
export function watchSheetPull(layer: HTMLElement, onBack: () => void) {
  let start: { x: number; y: number } | null = null;
  let pull: ReturnType<typeof pullOf> = null;
  let base = 0;
  let down = 0;
  let samples: Sample[] = [];
  let leaving = 0;

  const reset = () => {
    start = null;
    pull = null;
    samples = [];
  };

  const onStart = (event: TouchEvent) => {
    reset();
    const target = event.target instanceof Element ? event.target : null;
    if (leaving || event.touches.length !== 1 || !target || target.closest(TYPING)) return;
    const scroller = target.closest(".sheet-scroll");
    if (scroller && scroller.scrollTop > 0) return;
    start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  };

  const onMove = (event: TouchEvent) => {
    if (!start) return;
    const touch = event.touches[0];
    const dx = Math.abs(touch.clientX - start.x);
    const dy = touch.clientY - start.y;
    if (!pull) {
      const { slopPx, downRatio } = sheetPullMotion;
      // Up or sideways first: this touch is a scroll or a swipe to its end.
      if (dy < -slopPx || (dx > slopPx && dx * downRatio > dy)) return reset();
      if (dy < slopPx) return;
      pull = pullOf(layer);
      if (!pull) return reset();
      base = dy;
    }
    if (event.cancelable) event.preventDefault();
    down = Math.max(0, dy - base);
    pull.show(Math.min(1, down / pull.reach));
    samples.push({ y: touch.clientY, at: event.timeStamp });
    if (samples.length > 12) samples.shift();
  };

  const onEnd = (event: TouchEvent) => {
    const held = pull;
    const speed = pullSpeed(samples);
    reset();
    if (!held) return;
    if (event.type === "touchcancel" || !pullGoesBack(down, speed, held.reach)) return held.settle();
    onBack();
    // Back that did not close it (a guard in the way) gives the screen back.
    leaving = window.setTimeout(() => {
      leaving = 0;
      if (layer.isConnected) held.settle();
    }, 300);
  };

  layer.addEventListener("touchstart", onStart, { passive: true });
  layer.addEventListener("touchmove", onMove, { passive: false });
  layer.addEventListener("touchend", onEnd);
  layer.addEventListener("touchcancel", onEnd);
  return () => {
    window.clearTimeout(leaving);
    layer.removeEventListener("touchstart", onStart);
    layer.removeEventListener("touchmove", onMove);
    layer.removeEventListener("touchend", onEnd);
    layer.removeEventListener("touchcancel", onEnd);
  };
}
