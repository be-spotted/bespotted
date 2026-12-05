import { mdiClose } from "@mdi/js";
import { SUPPORT_COPY } from "@shared/features/moderation/supportCopy";
import { menuMotion } from "@shared/ui/tokens/menuMotion";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { springEasing, supportsLinearEasing } from "../../lib/springEasing";
import { Button, IconButton } from "../../ui/controls";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { AVATAR_FALLBACK, feedbackAnchor } from "./feedbackAnchor";

type Kind = "bug" | "idea";

const MAX_LENGTH = 2000;
const COUNTER_FROM = 1800;
const GAP = 4;
const EDGE = 8;

type Place = { style: CSSProperties; origin: { x: number; y: number } };

function place(): Place {
  const anchor = feedbackAnchor();
  if (anchor?.side === "beside") {
    const { rect } = anchor;
    return {
      style: { left: rect.right + EDGE, bottom: Math.max(EDGE, window.innerHeight - rect.bottom) },
      origin: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
    };
  }
  const rect = anchor?.rect;
  const top = rect ? rect.bottom + GAP : AVATAR_FALLBACK.top + AVATAR_FALLBACK.size + GAP;
  const right = rect ? window.innerWidth - rect.right : AVATAR_FALLBACK.right;
  return {
    style: { top, right: Math.max(EDGE, right) },
    origin: { x: window.innerWidth - right - AVATAR_FALLBACK.size / 2, y: top - GAP - AVATAR_FALLBACK.size / 2 },
  };
}

// The feedback form: a small note that grows out of the avatar (phone) or the
// rail's Opinia item (wide), docs/UI_GUIDELINES.md "Settings". One field; the
// kind is optional and nothing is chosen at first, which sends "other".
export function FeedbackNote({ ctx }: { ctx: MapCtx }) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [message, setMessage] = useState("");
  const [placed, setPlaced] = useState<Place | null>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const copy = SUPPORT_COPY[ctx.language];
  const open = ctx.feedbackOpen;

  // Closing keeps the words: the note comes back as it was left, until it is
  // sent. So a tap on the avatar, a sheet or Back never costs a message.
  useEffect(() => {
    if (!open) setPlaced(null);
  }, [open]);

  // The avatar can still be under the sheet the note was opened from, so the
  // place is read again on the next frame and when the window changes.
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => setPlaced(place());
    update();
    const frame = requestAnimationFrame(update);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
    };
  }, [open]);

  const shown = placed !== null;
  useLayoutEffect(() => {
    const note = noteRef.current;
    if (!shown || !note) return;
    const field = fieldRef.current;
    if (field) {
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight}px`;
      field.focus({ preventScroll: true });
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = note.getBoundingClientRect();
    const from = place().origin;
    note.style.transformOrigin = `${from.x - box.left}px ${from.y - box.top}px`;
    const { fromScale, fadeMs, spring, settleMs } = menuMotion;
    const easing = supportsLinearEasing() ? springEasing(spring, settleMs) : "cubic-bezier(0.2, 0, 0, 1)";
    note.animate({ transform: [`scale(${fromScale})`, "scale(1)"] }, { duration: settleMs, easing });
    note.animate({ opacity: [0, 1] }, { duration: fadeMs, easing: "linear" });
  }, [shown]);

  // A tap beside an empty note puts it away; written words are never lost to
  // a stray tap.
  const empty = message.trim().length === 0;
  const { closeFeedback } = ctx;
  useEffect(() => {
    if (!open || !empty) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element;
      // The control the note hangs on has its own click.
      if (noteRef.current?.contains(target) || target.closest?.("[data-feedback-anchor]")) return;
      closeFeedback();
    };
    document.addEventListener("pointerdown", onPointer, true);
    return () => document.removeEventListener("pointerdown", onPointer, true);
  }, [open, empty, closeFeedback]);

  // On a phone a sheet or the search that opens later takes the whole screen
  // and the avatar with it, so the note goes too and does not lie on top.
  const covered = !ctx.wide && (ctx.fullScreenOpen || ctx.searchFullscreenOpen || ctx.savedSpotsOpen || ctx.profileEditorOpen);
  const wasCovered = useRef(covered);
  useEffect(() => {
    if (open && covered && !wasCovered.current) closeFeedback();
    wasCovered.current = covered;
  }, [open, covered, closeFeedback]);

  if (!open || !placed) return null;
  const counter = message.length >= COUNTER_FROM ? `${message.length}/${MAX_LENGTH}` : null;
  const kinds: { value: Kind; label: string }[] = [
    { value: "bug", label: copy.bug },
    { value: "idea", label: copy.idea },
  ];
  return createPortal(
    <div ref={noteRef} className="feedback-note" role="group" aria-label={copy.feedbackTitle} style={placed.style}>
      <div className="feedback-note-head">
        <span>{copy.feedbackTo}</span>
        <IconButton icon={mdiClose} size={20} label={ctx.t.uiClose} tone="variant" onClick={ctx.closeFeedback} />
      </div>
      <textarea
        ref={fieldRef}
        className="feedback-note-field"
        rows={3}
        maxLength={MAX_LENGTH}
        aria-label={copy.feedbackPrompt}
        placeholder={copy.feedbackPrompt}
        value={message}
        onChange={(event) => {
          ctx.clearFeedbackError();
          setMessage(event.target.value);
          const field = event.target;
          field.style.height = "auto";
          field.style.height = `${field.scrollHeight}px`;
        }}
      />
      {ctx.feedbackError || counter ? (
        <div className="feedback-note-status">
          {ctx.feedbackError ? (
            <span role="alert">{ctx.feedbackError === "rate_limited" ? copy.feedbackRateLimited : copy.feedbackFailed}</span>
          ) : null}
          {counter ? <span className="feedback-note-counter">{counter}</span> : null}
        </div>
      ) : null}
      <div className="feedback-note-foot">
        <div className="option-chip-row" role="group" aria-label={copy.feedbackKindLabel}>
          {kinds.map((option) => {
            const on = kind === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={on}
                className={`option-chip md-label-medium${on ? " active" : ""}`}
                onClick={() => {
                  ctx.clearFeedbackError();
                  setKind(on ? null : option.value);
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <Button
          mode="contained"
          loading={ctx.feedbackSending}
          disabled={message.trim().length < 3 || ctx.feedbackSending}
          onClick={() =>
            void ctx.submitFeedback(kind ?? "other", message).then((sent) => {
              if (!sent) return;
              setKind(null);
              setMessage("");
            })
          }
        >
          {copy.send}
        </Button>
      </div>
    </div>,
    document.body,
  );
}
