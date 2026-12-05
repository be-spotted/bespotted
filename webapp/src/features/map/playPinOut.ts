import { pinOutMotion } from "@shared/ui/tokens/pinOutMotion";

// The way down as an easing: the pin gathers speed, like pinOutFrame's square.
const DOWN = "cubic-bezier(0.11, 0, 0.5, 0)";

// Plays a pin going out on an open pin's own canvas (the map's pins are drawn
// by pinOutFrame on the copies): over the size its classes give it, from the
// same tip. Returns what stops it early.
export function playPinOut(canvas: HTMLElement, onDone: () => void) {
  const { ms, drawIn, fadeFromShare } = pinOutMotion;
  const sink = canvas.animate(
    {
      transform: ["scale(1, 1)", `scale(${drawIn.x}, ${drawIn.y})`, "scale(0, 0)"],
      offset: [0, drawIn.share, 1],
      easing: ["linear", DOWN],
    },
    { duration: ms, fill: "forwards", composite: "add" },
  );
  const fade = canvas.animate({ opacity: [1, 1, 0], offset: [0, fadeFromShare, 1] }, { duration: ms, fill: "forwards" });
  let over = false;
  const finish = () => {
    if (over) return;
    over = true;
    onDone();
  };
  const timer = setTimeout(finish, ms);
  return () => {
    clearTimeout(timer);
    sink.cancel();
    fade.cancel();
    finish();
  };
}
