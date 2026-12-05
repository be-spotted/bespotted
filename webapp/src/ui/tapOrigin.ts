import { sheetGrowMotion } from "@shared/ui/tokens/sheetGrowMotion";

// Where a control sits on screen, with its corner.
export type OriginBox = { left: number; top: number; right: number; bottom: number; radius: number };

// What a screen was opened from: the control, while it is still on screen,
// and where it was at the tap.
export type TapOrigin = { el: Element | null; box: OriginBox };

const CONTROLS =
  "button, a[href], [role='button'], [role='link'], [role='tab'], [role='option'], [role='menuitem'], [role='menuitemradio']";

let last: (TapOrigin & { at: number }) | null = null;
let backUntil = -Infinity;

export function boxOf(el: Element): OriginBox {
  const rect = el.getBoundingClientRect();
  const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, radius };
}

// The control is still the place to go back to while it is on screen.
export function liveBox(origin: TapOrigin): OriginBox {
  const el = origin.el;
  if (!el?.isConnected || el.closest(".sheet-ghost")) return origin.box;
  const box = boxOf(el);
  return box.right > box.left && box.bottom > box.top ? box : origin.box;
}

export function markOrigin(el: Element | null, now = performance.now()) {
  last = el ? { el, box: boxOf(el), at: now } : null;
}

function markPoint(x: number, y: number, now: number) {
  const half = sheetGrowMotion.pointPx / 2;
  last = { el: null, box: { left: x - half, top: y - half, right: x + half, bottom: y + half, radius: half }, at: now };
}

// The tap a screen opening now came from, once.
export function takeOrigin(now = performance.now()): TapOrigin | null {
  const taken = last;
  last = null;
  return taken && now - taken.at <= sheetGrowMotion.claimMs ? { el: taken.el, box: taken.box } : null;
}

// Back, Escape and the Back button: the screen that comes again was already
// seen, so it only appears, and the Back button is no place to grow from.
export function markGoingBack(now = performance.now()) {
  last = null;
  backUntil = now + sheetGrowMotion.backWindowMs;
}

export const goingBack = (now = performance.now()) => now < backUntil;

// A row of a popup menu is gone once tapped: what it opens comes from the
// menu's button.
function originOf(target: Element): Element | null {
  if (target.closest("[role='menu']")) {
    const button = document.querySelector("[aria-haspopup='menu'][aria-expanded='true']");
    if (button) return button;
  }
  return target.closest(CONTROLS);
}

export function onTap(event: MouseEvent | KeyboardEvent, now = performance.now()) {
  backUntil = -Infinity;
  const target = event.target instanceof Element ? event.target : null;
  const el = target ? originOf(target) : null;
  if (el) markOrigin(el, now);
  // A tap on the map has no control; a key press has no place.
  else if ("clientX" in event && (event.detail > 0 || event.type === "pointerup")) markPoint(event.clientX, event.clientY, now);
  else last = null;
}

// Capture phase: the place is known before the tap's own handler opens
// anything. A map note opens on touchend and cancels the click, so the
// pointerup before it counts too; a row opened with Enter or Space opens from
// itself.
export function installTapOrigins() {
  document.addEventListener("pointerup", (event) => onTap(event), true);
  document.addEventListener("click", (event) => onTap(event), true);
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Enter" || event.key === " ") onTap(event);
    },
    true,
  );
}
