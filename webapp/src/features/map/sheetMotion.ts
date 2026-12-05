import { sheetFlingMotion } from "@shared/ui/tokens/sheetFlingMotion";

import { supportsLinearEasing } from "../../lib/springEasing";
import { flingEasing, isFling, settleDurationMs, settleEasing } from "./sheetMotionMath";

// The phone feed sheet moves only by transform, written straight to the
// element, so a drag or a change of stop never renders React or lays out the
// map screen. The frame is laid out at the full height and slid down; `shown`
// is how much of it is above the bottom edge. The rider (the locate and add
// buttons on the cards' edge) is laid out on the map state's stop.
export type SheetMotion = {
  attachFrame: (element: HTMLElement | null) => void;
  attachRider: (element: HTMLElement | null) => void;
  setStops: (peek: number, full: number) => void;
  // Stops a running change where it is, for a new touch.
  grab: () => number;
  follow: (shown: number) => void;
  // `velocity` in px/s, positive when the sheet grows.
  settle: (shown: number, velocity?: number) => void;
  // Where the sheet rests or is going.
  target: () => number;
};

type Running = {
  frame: Animation | null;
  rider: Animation | null;
  keyframes: [number, number];
  options: KeyframeAnimationOptions & { duration: number };
  startedAt: number;
};

const LATE_RIDER_MS = 32;

const translate = (y: number) => `translate3d(0, ${y}px, 0)`;
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export function createSheetMotion(): SheetMotion {
  let frame: HTMLElement | null = null;
  let rider: HTMLElement | null = null;
  let peek = 0;
  let full = 0;
  let shown = Number.NaN;
  let goal = Number.NaN;
  let running: Running | null = null;
  let pendingFrame = 0;

  const frameY = (value: number) => full - value;
  const riderY = (value: number) => peek - value;
  const ready = () => full > 0 && Number.isFinite(shown);

  const write = () => {
    if (!ready()) return;
    if (frame) frame.style.transform = translate(frameY(shown));
    if (rider) rider.style.transform = translate(riderY(shown));
  };

  const animateRider = (element: HTMLElement, run: Running) => {
    const [from, to] = run.keyframes;
    const animation = element.animate(
      [{ transform: translate(riderY(from)) }, { transform: translate(riderY(to)) }],
      run.options,
    );
    // Attached with the frame's slide (the same commit), it starts with it.
    // Attached later, after a long render, the slide has been running on the
    // compositor all along: pin this one to the timeline, or it would start
    // only once the render ends and trail the sheet.
    const elapsed = performance.now() - run.startedAt;
    const now = document.timeline.currentTime;
    if (elapsed > LATE_RIDER_MS && typeof now === "number") animation.startTime = now - elapsed;
    return animation;
  };

  const stop = () => {
    if (!running) return;
    running.frame?.cancel();
    running.rider?.cancel();
    running = null;
  };

  const currentShown = () => {
    if (!running || !frame) return shown;
    const matrix = new DOMMatrixReadOnly(getComputedStyle(frame).transform);
    return full - matrix.m42;
  };

  return {
    attachFrame(element) {
      if (frame && frame !== element) {
        stop();
        frame.style.transform = "";
      }
      frame = element;
      write();
    },
    attachRider(element) {
      if (rider && rider !== element) {
        running?.rider?.cancel();
        if (running) running.rider = null;
        rider.style.transform = "";
      }
      rider = element;
      write();
      if (rider && running) running.rider = animateRider(rider, running);
    },
    setStops(nextPeek, nextFull) {
      if (nextPeek === peek && nextFull === full) return;
      stop();
      peek = nextPeek;
      full = nextFull;
      write();
    },
    grab() {
      if (running) {
        shown = currentShown();
        stop();
        write();
      }
      return shown;
    },
    follow(next) {
      shown = next;
      if (pendingFrame) return;
      pendingFrame = requestAnimationFrame(() => {
        pendingFrame = 0;
        write();
      });
    },
    settle(next, velocity = 0) {
      if (pendingFrame) {
        cancelAnimationFrame(pendingFrame);
        pendingFrame = 0;
      }
      const from = Number.isFinite(shown) ? currentShown() : next;
      stop();
      shown = next;
      goal = next;
      write();
      const distance = next - from;
      if (!frame || !ready() || Math.abs(distance) < 1 || reducedMotion()) return;
      // A thrown sheet rides a spring from the finger's speed and may pass a
      // stop it can go under. At its full height there is nothing above it.
      const thrown = isFling(distance, velocity) && supportsLinearEasing();
      const duration = thrown ? sheetFlingMotion.settleMs : settleDurationMs(distance, full - peek);
      const easing = thrown
        ? flingEasing(distance, velocity, next < full ? sheetFlingMotion.passMaxPx : 0)
        : settleEasing(distance, velocity, duration);
      const options = { duration, easing };
      const run: Running = { frame: null, rider: null, keyframes: [from, next], options, startedAt: performance.now() };
      run.frame = frame.animate([{ transform: translate(frameY(from)) }, { transform: translate(frameY(next)) }], options);
      if (rider) run.rider = animateRider(rider, run);
      run.frame.onfinish = () => {
        if (running === run) running = null;
      };
      running = run;
    },
    target: () => goal,
  };
}
