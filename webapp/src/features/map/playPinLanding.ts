import { SPOT_PIN_COLORS, type SpotPinLook } from "@shared/features/map/spotPin";
import { pinLandMotion } from "@shared/ui/tokens/pinLandMotion";

import { playHaptic } from "../../lib/haptics";
import { springEasing, supportsLinearEasing } from "../../lib/springEasing";
import { motionTokens } from "./motionTokens";

const FALL = "cubic-bezier(0.5, 0, 1, 0.6)";
const BS_EASE = "cubic-bezier(0.2, 0, 0, 1)";

const at = (y: number, scaleX: number, scaleY: number) => `translateY(${y}px) scale(${scaleX}, ${scaleY})`;

type Landing<Look> = {
  element: HTMLElement;
  canvas: HTMLElement;
  look: Look;
  // Paints the pin again on its canvas, with the ring this far.
  redraw: (look: Look) => void;
  onDone: () => void;
};

// Plays the landing on an open pin's element: its canvas falls and gives way,
// a ring spreads on the map under its tip, and the time ring draws itself.
// Returns what stops it early.
export function playPinLanding<Look extends SpotPinLook>({ element, canvas, look, redraw, onDone }: Landing<Look>) {
  const { dropPx, dropMs, fadeMs, squash, squashMs, spring, settleMs, ringMs, ripple } = pinLandMotion;
  const total = dropMs + squashMs + settleMs;
  const settle = supportsLinearEasing() ? springEasing(spring, settleMs) : BS_EASE;
  // Added to the open pin's own scale, so the styles need not know of it.
  const fall = canvas.animate(
    {
      transform: [at(-dropPx, 1, 1), at(0, 1, 1), at(0, squash.x, squash.y), at(0, 1, 1)],
      offset: [0, dropMs / total, (dropMs + squashMs) / total, 1],
      easing: [FALL, BS_EASE, settle],
    },
    { duration: total, composite: "add" },
  );
  canvas.animate({ opacity: [0, 1] }, { duration: fadeMs, easing: "linear" });

  const wave = document.createElement("div");
  wave.className = "spot-open-pin-wave";
  wave.style.color = look.kind === "meetup" ? SPOT_PIN_COLORS.meetup : SPOT_PIN_COLORS.post;
  wave.style.setProperty("--wave-size", `${ripple.sizePx}px`);
  element.appendChild(wave);
  wave.animate(
    { transform: ["scale(0.2)", "scale(1)"], opacity: [ripple.opacity, 0] },
    { duration: ripple.ms, delay: dropMs, easing: BS_EASE },
  );

  const ease = motionTokens().ease;
  const startAt = performance.now() + dropMs;
  let frame = 0;
  const draw = (now: number) => {
    const share = Math.min(1, Math.max(0, (now - startAt) / ringMs));
    redraw({ ...look, life: look.life * ease(share) });
    frame = share < 1 ? requestAnimationFrame(draw) : 0;
  };
  draw(performance.now());

  let over = false;
  const finish = () => {
    if (over) return;
    over = true;
    wave.remove();
    onDone();
  };
  const timer = setTimeout(finish, Math.max(total, dropMs + ringMs, dropMs + ripple.ms));
  // Felt as the pin touches the map.
  const touch = setTimeout(() => playHaptic("publish"), dropMs);

  return () => {
    clearTimeout(timer);
    clearTimeout(touch);
    cancelAnimationFrame(frame);
    fall.cancel();
    if (frame) redraw(look);
    frame = 0;
    finish();
  };
}
