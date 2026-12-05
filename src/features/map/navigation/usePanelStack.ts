import { useEffect, useRef } from "react";

import {
  PANEL_KEYS,
  panelsToClose,
  type PanelKey,
  type PanelState,
  type ReplacedBy,
} from "./panelStack";

const signatureOf = (state: PanelState) =>
  [
    PANEL_KEYS.map((key) => (state[key] ? 1 : 0)).join(""),
    state.spotId ?? "",
    state.spotRequest ?? 0,
  ].join(":");

// The one place that keeps the panel stack right. Panels are opened from many
// places (map, search, feed, push, deep links, publish), and each opener only
// sets its own state, so a panel left open above a newly opened one hid it and
// back or Escape closed the hidden one first.
export function usePanelStack(
  state: PanelState,
  close: (keys: PanelKey[]) => void,
  replacedBy?: ReplacedBy,
) {
  const latest = useRef({ state, close, replacedBy });
  latest.current = { state, close, replacedBy };
  const previous = useRef(state);
  const signature = signatureOf(state);
  useEffect(() => {
    const { state: next, close: closeKeys, replacedBy: table } = latest.current;
    const stale = panelsToClose(previous.current, next, table);
    previous.current = next;
    if (stale.length) closeKeys(stale);
  }, [signature]);
}
