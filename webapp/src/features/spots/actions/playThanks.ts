import { thanksMotion } from "@shared/ui/tokens/thanksMotion";

import { springEasing, supportsLinearEasing } from "../../../lib/springEasing";

const BS_EASE = "cubic-bezier(0.2, 0, 0, 1)";

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

// The answer to a thanks the person just gave: the heart in this icon slot
// comes in on a spring, and sparks leave it once, evenly around it.
export function playThanks(icon: HTMLElement) {
  if (reducedMotion()) return;
  const { fromScale, spring, settleMs, sparks } = thanksMotion;
  const easing = supportsLinearEasing() ? springEasing(spring, settleMs) : BS_EASE;
  icon.firstElementChild?.animate({ transform: [`scale(${fromScale})`, "scale(1)"] }, { duration: settleMs, easing });
  for (let index = 0; index < sparks.count; index += 1) {
    // A quarter step off, so no spark flies straight up, down or sideways.
    const angle = ((index + 0.25) / sparks.count) * Math.PI * 2;
    const at = (distance: number) =>
      `translate(${(Math.cos(angle) * distance).toFixed(2)}px, ${(Math.sin(angle) * distance).toFixed(2)}px)`;
    const spark = document.createElement("span");
    spark.className = "thanks-spark";
    spark.style.setProperty("--spark-size", `${sparks.sizePx}px`);
    icon.appendChild(spark);
    const flight = spark.animate(
      { transform: [at(sparks.fromPx), at(sparks.toPx)], opacity: [1, 0] },
      { duration: sparks.ms, easing: BS_EASE },
    );
    flight.onfinish = flight.oncancel = () => spark.remove();
  }
}
