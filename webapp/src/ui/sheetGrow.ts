import { sheetGrowMotion } from "@shared/ui/tokens/sheetGrowMotion";
import { sheetPullMotion } from "@shared/ui/tokens/sheetPullMotion";

import { goingBack, liveBox, takeOrigin, type OriginBox, type TapOrigin } from "./tapOrigin";

const BS_EASE = "cubic-bezier(0.2, 0, 0, 1)";

type Layer = Pick<DOMRect, "left" | "top" | "right" | "height">;

const round = (value: number) => Math.round(value * 10) / 10;

// The layer as a window, `share` of the way from the control (0) to the whole
// layer (1): the top of the layer starts where the control's top is.
function windowAt(box: OriginBox, layer: Layer, share: number) {
  const left = (from: number) => round(from * (1 - share));
  const px = (from: number) => Math.max(0, left(from));
  const inset = [0, px(layer.right - box.right), px(layer.height - (box.bottom - box.top)), px(box.left - layer.left)];
  return {
    transform: `translateY(${left(box.top - layer.top)}px)`,
    clipPath: `inset(${inset.map((value) => `${value}px`).join(" ")} round ${left(box.radius)}px)`,
  };
}

// It starts as the control and grows until it is the layer, or `upTo` of it.
export function growKeyframes(box: OriginBox, layer: Layer, upTo = 1) {
  const from = windowAt(box, layer, 0);
  const to = windowAt(box, layer, upTo);
  return { transform: [from.transform, to.transform], clipPath: [from.clipPath, to.clipPath] };
}

export const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

// Wide screens keep the side panel's own slide.
const moves = (layer: Element) => !layer.closest(".map-screen.wide") && !reducedMotion();

type Opened = { origin: TapOrigin | null; parent: Node | null };
const opened = new WeakMap<Element, Opened>();
// The last screen that grew or rose, and when it is fully in.
let lastEntry: { layer: Element | null; ends: number } = { layer: null, ends: -Infinity };
// Layers shrinking away, with the z-index of the layer they copy.
const shrinking = new Map<HTMLElement, number>();
// How far a finger has pulled a layer back toward what opened it.
const pulled = new WeakMap<Element, number>();

// A finger pulls a phone screen down, back into what it was opened from
// (sheetPull.ts drives it). `show` puts the layer that share of the way back,
// `settle` lets it come back whole. Null where screens do not move.
export function pullOf(layer: HTMLElement) {
  const entry = opened.get(layer);
  if (!entry) return null;
  const rect = layer.getBoundingClientRect();
  const box = entry.origin ? liveBox(entry.origin) : null;
  // A screen with nothing to go back into follows the finger down whole.
  const frameAt = (share: number) =>
    box ? windowAt(box, rect, 1 - share) : { transform: `translateY(${round(share * rect.height)}px)`, clipPath: "none" };
  const put = (share: number) => {
    const frame = frameAt(share);
    layer.style.transform = frame.transform;
    layer.style.clipPath = frame.clipPath;
  };
  return {
    // The finger's way down that takes the screen all the way back.
    reach: box ? Math.max(box.top - rect.top, sheetPullMotion.minReachPx) : rect.height,
    show: (share: number) => {
      pulled.set(layer, share);
      put(share);
    },
    settle: () => {
      const from = frameAt(pulled.get(layer) ?? 0);
      const whole = frameAt(0);
      pulled.delete(layer);
      layer.style.transform = "";
      layer.style.clipPath = "";
      layer.animate(
        { transform: [from.transform, whole.transform], clipPath: [from.clipPath, whole.clipPath] },
        { duration: sheetPullMotion.settleMs, easing: BS_EASE },
      );
    },
  };
}

// A screen opening on a phone grows out of the control that was tapped.
// Without one it keeps the rise every sheet has (sheets.css), and after Back
// it only appears.
export function enterLayer(layer: HTMLElement, now = performance.now()) {
  if (opened.has(layer) || !moves(layer)) return;
  const back = goingBack(now);
  const origin = back ? null : takeOrigin(now);
  opened.set(layer, { origin, parent: layer.parentNode });
  if (back) {
    layer.style.animation = "none";
    return;
  }
  const { ms, fadeMs } = sheetGrowMotion;
  lastEntry = { layer, ends: now + ms };
  // A screen opened while another shrinks away comes in over it.
  for (const [ghost, z] of shrinking) ghost.style.zIndex = String(z - 1);
  if (!origin) return;
  layer.style.animation = "none";
  layer.animate(growKeyframes(origin.box, layer.getBoundingClientRect()), { duration: ms, easing: BS_EASE });
  layer.animate({ opacity: [0, 1] }, { duration: fadeMs, easing: "linear" });
}

const scrollsOf = (layer: Element) =>
  [layer, ...layer.querySelectorAll("*")].flatMap((el, index) =>
    el.scrollTop || el.scrollLeft ? [{ index, top: el.scrollTop, left: el.scrollLeft }] : [],
  );

// A still copy of the closed layer, since React has already taken it away.
function ghostOf(layer: HTMLElement, scrolls: ReturnType<typeof scrollsOf>, parent: Node, before: Node | null) {
  const ghost = layer.cloneNode(true) as HTMLElement;
  ghost.classList.replace("sheet-layer", "sheet-ghost");
  ghost.removeAttribute("role");
  ghost.removeAttribute("aria-modal");
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  ghost.style.animation = "none";
  ghost.style.pointerEvents = "none";
  for (const el of [ghost, ...ghost.querySelectorAll("[id], [name], [autoplay]")]) {
    el.removeAttribute("id");
    el.removeAttribute("name");
    el.removeAttribute("autoplay");
  }
  parent.insertBefore(ghost, before?.parentNode === parent ? before : null);
  const all = [ghost, ...ghost.querySelectorAll("*")];
  for (const { index, top, left } of scrolls) {
    all[index].scrollTop = top;
    all[index].scrollLeft = left;
  }
  return ghost;
}

// Shrinks back into the control it came from, or falls the way it rose. A
// layer the finger pulled part of the way goes on from there, in less time.
function shrink(ghost: HTMLElement, origin: TapOrigin | null, z: number, pull: number) {
  ghost.style.zIndex = String(z + 1);
  shrinking.set(ghost, z);
  // The copy came with the pull's own styles: measured whole, moved by the animation.
  ghost.style.transform = "";
  ghost.style.clipPath = "";
  const { fadeMs } = sheetGrowMotion;
  const backMs = Math.max(sheetPullMotion.minBackMs, sheetGrowMotion.backMs * (1 - pull));
  const timing = { duration: backMs, easing: BS_EASE, fill: "forwards" as const };
  const rect = ghost.getBoundingClientRect();
  const fallen = round(pull * rect.height);
  const motion = origin
    ? growKeyframes(liveBox(origin), rect, 1 - pull)
    : { transform: [`translateY(${fallen + 24}px)`, `translateY(${fallen}px)`] };
  const reversed = Object.fromEntries(Object.entries(motion).map(([key, frames]) => [key, [...frames].reverse()]));
  ghost.animate(reversed, timing).onfinish = () => {
    shrinking.delete(ghost);
    ghost.remove();
  };
  ghost.animate(
    { opacity: [1, 0] },
    origin ? { duration: fadeMs, delay: backMs - fadeMs, easing: "linear", fill: "forwards" } : timing,
  );
}

// A screen closing on a phone. Closed on its own (Back, Escape, close) it
// shrinks into what opened it, over whatever is under it. Replaced by a screen
// opening at the same time, it stays still under that one until it is in.
export function leaveLayer(layer: HTMLElement) {
  const entry = opened.get(layer);
  if (!entry || !layer.isConnected || !moves(layer)) return;
  const parent = layer.parentNode ?? entry.parent;
  const before = layer.nextSibling;
  const scrolls = scrollsOf(layer);
  const z = parseInt(getComputedStyle(layer).zIndex, 10) || 0;
  const pull = pulled.get(layer) ?? 0;
  queueMicrotask(() => {
    // Still on the page: a remount in development, not a close.
    if (layer.isConnected) return;
    opened.delete(layer);
    if (!parent?.isConnected) return;
    const ghost = ghostOf(layer, scrolls, parent, before);
    const settle = (now: number) => {
      const replaced = lastEntry.layer !== layer && now < lastEntry.ends;
      if (goingBack(now) || !replaced) {
        shrink(ghost, entry.origin, z, pull);
      } else {
        ghost.style.zIndex = String(z - 1);
        window.setTimeout(() => ghost.remove(), lastEntry.ends - now);
      }
    };
    if (goingBack()) settle(performance.now());
    // The screen replacing this one may open a moment later, from an effect.
    else requestAnimationFrame(() => settle(performance.now()));
  });
}
