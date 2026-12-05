import { useEffect, useState } from "react";

export type ToastTone = "info" | "error";

export type ToastItem = {
  id: number;
  text: string;
  tone: ToastTone;
  action?: { label: string; onClick: () => void };
};

const SHOW_MS = 4_000;
// A text that says how to fix something wraps to more lines and needs longer.
const LONG_TEXT = 48;
const LONG_SHOW_MS = 8_000;

export const toastShowMs = (text: string) => (text.length > LONG_TEXT ? LONG_SHOW_MS : SHOW_MS);

// The one toast of the web app (docs/UI_GUIDELINES.md "Dialogs and toasts"):
// one line (a longer text wraps and stays longer), at most one action, shown one at a time from a queue. It waits
// while the pointer or a finger is on it; a tap on the text dismisses it.
export function ToastHost({ items, onDone }: { items: readonly ToastItem[]; onDone: (id: number) => void }) {
  const current = items[0];
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!current || held) return;
    const timer = setTimeout(() => onDone(current.id), toastShowMs(current.text));
    return () => clearTimeout(timer);
  }, [current, held, onDone]);

  useEffect(() => setHeld(false), [current?.id]);

  return (
    <div className="toast-host" role="status" aria-live="polite">
      {current ? (
        <div
          key={current.id}
          className={`toast${current.tone === "error" ? " error" : ""}`}
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          <span className="toast-text" onClick={() => onDone(current.id)}>
            {current.text}
          </span>
          {current.action ? (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                current.action?.onClick();
                onDone(current.id);
              }}
            >
              {current.action.label}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
