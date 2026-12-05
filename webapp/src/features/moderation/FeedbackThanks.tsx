import { mdiCheck } from "@mdi/js";
import { menuMotion } from "@shared/ui/tokens/menuMotion";
import { SUPPORT_COPY } from "@shared/features/moderation/supportCopy";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { springEasing, supportsLinearEasing } from "../../lib/springEasing";
import { MdiIcon } from "../../ui/MdiIcon";
import { AVATAR_FALLBACK, feedbackAnchor } from "./feedbackAnchor";

const SHOWN_MS = 2600;
const GAP = 8;

let sentAt = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

// Called when a feedback message was stored.
export function showFeedbackThanks() {
  sentAt = Date.now();
  for (const listener of listeners) listener();
}

// The thanks for a sent message: it comes out of the control the note hung
// on, on the menu spring, and leaves by itself. Not a toast, so the answer
// is where the person was looking.
export function FeedbackThanks({ language }: { language: "pl" | "en" }) {
  const at = useSyncExternalStore(subscribe, () => sentAt);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!at) return;
    const anchor = feedbackAnchor();
    if (anchor?.side === "beside") {
      setStyle({ left: anchor.rect.right + GAP, top: anchor.rect.top + anchor.rect.height / 2 - 20, transformOrigin: "left center" });
    } else {
      const rect = anchor?.rect;
      const top = rect ? rect.top + rect.height / 2 - 20 : AVATAR_FALLBACK.top + 2;
      const right = rect ? window.innerWidth - rect.left + GAP : AVATAR_FALLBACK.right + AVATAR_FALLBACK.size + GAP;
      setStyle({ right, top, transformOrigin: "right center" });
    }
    const timer = setTimeout(() => setStyle(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [at]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!style || !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { fromScale, fadeMs, spring, settleMs } = menuMotion;
    const easing = supportsLinearEasing() ? springEasing(spring, settleMs) : "cubic-bezier(0.2, 0, 0, 1)";
    el.animate({ transform: [`scale(${fromScale})`, "scale(1)"] }, { duration: settleMs, easing });
    el.animate({ opacity: [0, 1] }, { duration: fadeMs, easing: "linear" });
  }, [style]);

  // The status region is always in the page, so a screen reader hears the
  // text when it arrives.
  return createPortal(
    <div role="status">
      {style ? (
        <div ref={ref} className="feedback-thanks" style={style}>
          <MdiIcon path={mdiCheck} size={20} />
          {SUPPORT_COPY[language].feedbackSent}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
