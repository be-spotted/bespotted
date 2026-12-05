import { pressMotion } from "@shared/ui/tokens/pressMotion";

import { springEasing } from "./springEasing";

// Controls that read as objects: buttons, chips, round map buttons and the
// phone's post cards. Rows and tabs are not here, they only tint
// (docs/UI_GUIDELINES.md "Motion and feedback").
export const PRESSABLE = [
  ".md-button",
  ".icon-button",
  ".pill-button",
  ".option-chip",
  ".topic-pill",
  ".post-action",
  ".top-action-button",
  ".map-round-fab",
  ".map-primary-fab",
  ".feed-card",
  ".feed-map-button",
  ".google-sign-in-button",
  ".login-primary-button",
  ".login-secondary-button",
  ".settings-swatch",
].join(", ");

const INERT = ':disabled, [aria-disabled="true"]';
const BS_EASE = "cubic-bezier(0.2, 0, 0, 1)";

type Press = {
  el: HTMLElement;
  pointerId: number;
  x: number;
  y: number;
  timer: ReturnType<typeof setTimeout> | null;
  down: Animation | null;
};

type Host = {
  doc: Pick<Document, "addEventListener" | "removeEventListener">;
  reducedMotion: () => boolean;
  springCurve: string;
};

function browserHost(): Host {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Without linear() the release has no spring and eases back instead.
  const hasLinear = window.CSS?.supports?.("animation-timing-function", "linear(0, 1)") ?? false;
  return {
    doc: document,
    reducedMotion: () => reduced.matches,
    springCurve: hasLinear ? springEasing(pressMotion.spring, pressMotion.settleMs) : BS_EASE,
  };
}

const scale = (value: number) => `scale(${value})`;

// One listener set for the whole app. The scale is a Web Animation added on
// top of the control's own transform, so no control's CSS has to know of it.
export function installPressFeedback(host: Host = browserHost()): () => void {
  let press: Press | null = null;

  const begin = (current: Press) => {
    current.timer = null;
    current.down = current.el.animate(
      { transform: [scale(1), scale(pressMotion.scale)] },
      { duration: pressMotion.inMs, easing: BS_EASE, fill: "forwards", composite: "add" },
    );
  };

  const release = (current: Press) => {
    if (!current.down) return;
    const reached = Number(current.down.effect?.getComputedTiming().progress ?? 1);
    current.down.cancel();
    current.el.animate(
      { transform: [scale(1 - (1 - pressMotion.scale) * reached), scale(1)] },
      { duration: pressMotion.settleMs, easing: host.springCurve, composite: "add" },
    );
  };

  // A tap that ended before the touch delay still gets its answer.
  const pulse = (el: HTMLElement) => {
    const total = pressMotion.inMs + pressMotion.settleMs;
    el.animate(
      {
        transform: [scale(1), scale(pressMotion.scale), scale(1)],
        offset: [0, pressMotion.inMs / total, 1],
        easing: [BS_EASE, host.springCurve],
      },
      { duration: total, composite: "add" },
    );
  };

  const end = (tapped: boolean) => {
    const current = press;
    if (!current) return;
    press = null;
    if (current.timer !== null) {
      clearTimeout(current.timer);
      if (tapped) pulse(current.el);
      return;
    }
    release(current);
  };

  const onDown = (event: PointerEvent) => {
    end(false);
    if (!event.isPrimary || event.button !== 0 || host.reducedMotion()) return;
    const el = (event.target as Element | null)?.closest?.<HTMLElement>(PRESSABLE);
    if (!el || el.matches(INERT)) return;
    const current: Press = { el, pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer: null, down: null };
    press = current;
    if (event.pointerType === "touch") current.timer = setTimeout(() => begin(current), pressMotion.touchDelayMs);
    else begin(current);
  };

  const onMove = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.pointerId) return;
    if (press.timer !== null) {
      const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
      if (moved > pressMotion.touchSlopPx) end(false);
      return;
    }
    // A mouse that slides off the control lets it go: a click would not land.
    if (event.pointerType !== "touch" && !press.el.contains(event.target as Node | null)) end(false);
  };

  const onUp = (event: PointerEvent) => {
    if (press && event.pointerId === press.pointerId) end(true);
  };
  const onCancel = (event: PointerEvent) => {
    if (press && event.pointerId === press.pointerId) end(false);
  };

  const options = { capture: true, passive: true } as const;
  host.doc.addEventListener("pointerdown", onDown, options);
  host.doc.addEventListener("pointermove", onMove, options);
  host.doc.addEventListener("pointerup", onUp, options);
  host.doc.addEventListener("pointercancel", onCancel, options);
  return () => {
    end(false);
    host.doc.removeEventListener("pointerdown", onDown, options);
    host.doc.removeEventListener("pointermove", onMove, options);
    host.doc.removeEventListener("pointerup", onUp, options);
    host.doc.removeEventListener("pointercancel", onCancel, options);
  };
}
