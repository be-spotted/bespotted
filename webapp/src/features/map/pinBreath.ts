import { SPOT_PIN, SPOT_PIN_COLORS } from "@shared/features/map/spotPin";
import { pinBreathMotion } from "@shared/ui/tokens/pinBreathMotion";

import { breathDelayMs } from "@shared/features/map/pinBreathPins";

export { breathDelayMs, breathingPins } from "@shared/features/map/pinBreathPins";

// The ring of a meetup that is running, the size of a pin's disk. The styles
// alone move it (mapPreviews.css), with the numbers given here as variables.
export function breathRing(pinScale: number, now: number) {
  const { halfMs, fromScale, toScale, restOpacity, peakOpacity, widthPx } = pinBreathMotion;
  const ring = document.createElement("div");
  ring.className = "pin-breath";
  ring.setAttribute("aria-hidden", "true");
  const style: Record<string, string> = {
    "--pin-scale": String(pinScale),
    "--breath-disk": `${SPOT_PIN.DISK * 2}px`,
    "--breath-color": SPOT_PIN_COLORS.meetup,
    "--breath-ms": `${halfMs}ms`,
    "--breath-delay": `${breathDelayMs(now)}ms`,
    "--breath-from": String(fromScale),
    "--breath-to": String(toScale),
    "--breath-rest": String(restOpacity),
    "--breath-peak": String(peakOpacity),
    "--breath-width": `${widthPx}px`,
  };
  for (const [name, value] of Object.entries(style)) ring.style.setProperty(name, value);
  return ring;
}

// The same ring for the open pin: in a frame laid over its canvas, which the
// styles size and move exactly as they do the canvas, so the ring stays on
// the disk while the pin grows, follows a swipe or closes.
export function breathFrame(pinScale: number, now: number) {
  const frame = document.createElement("div");
  frame.className = "pin-breath-frame";
  frame.style.setProperty("--breath-middle", `${((SPOT_PIN.TIP - SPOT_PIN.MIDDLE) / SPOT_PIN.HEIGHT) * 100}%`);
  frame.appendChild(breathRing(pinScale, now));
  return frame;
}
