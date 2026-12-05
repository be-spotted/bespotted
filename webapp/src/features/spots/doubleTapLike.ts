import { mdiHeart, mdiHeartOutline } from "@mdi/js";

import type { SpotWithMetrics } from "@shared/app/types";

import {
  forgetTap,
  isSecondTap as isSecondPostTap,
  rememberTap as rememberPostTap,
  type TapOrigin,
} from "@shared/features/spots/postDoubleTap";

export { DOUBLE_TAP_MS, forgetTap } from "@shared/features/spots/postDoubleTap";

// A control under the tap keeps its own action and never counts as a tap on
// the post. The text area of a feed row and a photo are controls that do.
const CONTROL = "button, a, input, textarea, select, label, video, [role='button']";
const POST_SURFACE = ".post-open, .media-press";

type TapEvent = Pick<MouseEvent, "clientX" | "clientY" | "target" | "timeStamp">;

const tapOf = (event: TapEvent) => ({ at: event.timeStamp, x: event.clientX, y: event.clientY });

export const tapsThePost = (event: TapEvent) => {
  const control = (event.target as Element | null)?.closest(CONTROL);
  return !control || control.matches(POST_SURFACE);
};

// The tap memory is shared with the app (src/features/spots/postDoubleTap.ts).
export const isSecondTap = (spotId: string, event: TapEvent, accept: TapOrigin[]) =>
  isSecondPostTap(spotId, tapOf(event), accept);

export const rememberTap = (spotId: string, origin: TapOrigin, event: TapEvent) =>
  rememberPostTap(spotId, origin, tapOf(event));

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

// A small heart where the finger or pointer was: filled for a thanks, an
// outline when it is taken back.
function showHeart(x: number, y: number, liked: boolean) {
  if (reducedMotion()) return;
  const heart = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  heart.setAttribute("viewBox", "0 0 24 24");
  heart.setAttribute("aria-hidden", "true");
  heart.classList.add("like-burst");
  heart.style.left = `${x}px`;
  heart.style.top = `${y}px`;
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "currentColor");
  path.setAttribute("d", liked ? mdiHeart : mdiHeartOutline);
  heart.append(path);
  document.body.append(heart);
  const remove = () => heart.remove();
  heart.addEventListener("animationend", remove);
  window.setTimeout(remove, 1200);
}

type LikeCtx = { readOnlyGuest: boolean; toggleLike: (spot: SpotWithMetrics) => unknown };

// The same toggle as the heart button, so a guest gets its sign-in prompt.
// Your own post has no heart to press.
export function likeByDoubleTap(ctx: LikeCtx, spot: SpotWithMetrics, event: TapEvent) {
  forgetTap();
  if (spot.mine) return;
  if (!ctx.readOnlyGuest) showHeart(event.clientX, event.clientY, !spot.liked);
  void ctx.toggleLike(spot);
}

// The second click of a double click would select a word; a field keeps it.
export function keepSelectionOnDoubleClick(event: React.MouseEvent) {
  const field = (event.target as Element).closest("input, textarea, [contenteditable='true']");
  if (event.detail > 1 && !field) event.preventDefault();
}
