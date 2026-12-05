import { sheetGrowMotion } from "../tokens/sheetGrowMotion";

// Where a control sits in the window, with its corner.
export type OriginBox = { left: number; top: number; right: number; bottom: number; radius: number };

// What a screen was opened from: where the control was at the tap, and how to
// find it again while it is still on screen.
export type TapOrigin = { box: OriginBox; live: (() => OriginBox | null) | null };

let last: (TapOrigin & { at: number }) | null = null;
let backUntil = -Infinity;

// A control the person tapped, so the screen it opens grows out of it
// (webapp/src/ui/tapOrigin.ts). `live` measures it again when the screen
// goes back into it.
export function markOrigin(box: OriginBox, live: (() => OriginBox | null) | null = null, now = Date.now()) {
  backUntil = -Infinity;
  last = { box, live, at: now };
}

// The tap a screen opening now came from, once.
export function takeOrigin(now = Date.now()): TapOrigin | null {
  const taken = last;
  last = null;
  return taken && now - taken.at <= sheetGrowMotion.claimMs ? { box: taken.box, live: taken.live } : null;
}

// A tap that a screen opening soon may still claim.
export const tapPending = (now = Date.now()) => !!last && now - last.at <= sheetGrowMotion.claimMs;

// The control is still the place to go back to while it is on screen.
export function liveBox(origin: TapOrigin): OriginBox {
  const box = origin.live?.();
  return box && box.right > box.left && box.bottom > box.top ? box : origin.box;
}

// Back: the screen that comes again was already seen, so it only appears.
export function markGoingBack(now = Date.now()) {
  last = null;
  backUntil = now + sheetGrowMotion.backWindowMs;
}

export const goingBack = (now = Date.now()) => now < backUntil;

type Measurable = { getBoundingClientRect?: () => { x: number; y: number; width: number; height: number } };

// A mounted view's box in the window, or null once it is gone. The host
// element's DOM rect (React Native 0.82 and later) is read synchronously.
export function boxOfView(view: unknown, radius: number): OriginBox | null {
  const rect = (view as Measurable | null)?.getBoundingClientRect?.();
  if (!rect || rect.width <= 0 || rect.height <= 0) return null;
  return { left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height, radius };
}

// A round control (an icon button, the avatar): its corner is half its size.
export function markRoundViewOrigin(view: { current: unknown }) {
  const round = () => {
    const box = boxOfView(view.current, 0);
    return box ? { ...box, radius: Math.min(box.right - box.left, box.bottom - box.top) / 2 } : null;
  };
  const box = round();
  if (box) markOrigin(box, round);
}
