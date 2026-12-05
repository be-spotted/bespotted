import { useCallback, useEffect, useState, type CSSProperties } from "react";

import { MAP_COPY } from "@shared/features/map/mapCopy";
import { toastKind } from "@shared/features/map/view/toastMessages";

import { ToastHost, type ToastItem } from "../../ui/Toast";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

let nextId = 1;

// Shared code reports with setSnack(text); each new text joins the toast
// queue, and the snack is cleared so the same text can come again.
export function SnackbarHost({ ctx }: { ctx: MapCtx }) {
  const { snack, setSnack, language, feedSnapPoints } = ctx;
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    if (!snack) return;
    setSnack("");
    const kind = toastKind(snack);
    if (kind === "redundant") return;
    // A failed refresh keeps the older list, and the quiet note that says so
    // stays until a load works (FeedStaleNote), so it needs no toast too.
    if (snack === MAP_COPY[language].feedLoadFailed) return;
    setItems((queue) =>
      queue.some((item) => item.text === snack) ? queue : [...queue, { id: nextId++, text: snack, tone: kind }],
    );
  }, [language, setSnack, snack]);

  // The note that asks to accept the rules is over once the rules step closes.
  const legalRequired = ctx.t.legalRequired;
  useEffect(() => {
    if (!ctx.legalGateOpen) setItems((queue) => queue.filter((item) => item.text !== legalRequired));
  }, [ctx.legalGateOpen, legalRequired]);

  const done = useCallback((id: number) => setItems((queue) => queue.filter((item) => item.id !== id)), []);
  // The phone toast rides the top of the card row, like "+" and locate.
  const anchor = { "--toast-cards": `${feedSnapPoints.peek}px` } as CSSProperties;
  return (
    <div className="toast-anchor" style={anchor}>
      <ToastHost items={items} onDone={done} />
    </div>
  );
}
