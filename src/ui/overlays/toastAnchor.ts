import { valueStore } from "../../lib/valueStore";

// Where the phone toast sits (webapp/src/styles/layout.css, the toast section):
// 12px over the card row and left of "+" and locate in the map state; above
// "Mapa", "+" and the reply field over the list, a post or a panel; over the
// map under the top buttons while the composer sheet fills the bottom.
export type ToastAnchor = { kind: "cards"; cardsTop: number } | { kind: "list" } | { kind: "composer" };

export const TOAST_PLACEMENT = { cardsGap: 12, cardsRight: 84, listBottom: 88, composerTop: 64 } as const;

const LIST_ANCHOR: ToastAnchor = { kind: "list" };
const COMPOSER_ANCHOR: ToastAnchor = { kind: "composer" };
const anchorStore = valueStore<ToastAnchor>(LIST_ANCHOR);

export const toastAnchor = {
  get: anchorStore.get,
  subscribe: anchorStore.subscribe,
  set: (next: ToastAnchor) => {
    const current = anchorStore.get();
    if (current.kind === next.kind && (next.kind !== "cards" || (current.kind === "cards" && current.cardsTop === next.cardsTop))) return;
    anchorStore.set(next.kind === "list" ? LIST_ANCHOR : next.kind === "composer" ? COMPOSER_ANCHOR : next);
  },
};

// Whether a toast is on screen, so the list's bottom fade can grow under it.
export const toastShown = valueStore(false);
