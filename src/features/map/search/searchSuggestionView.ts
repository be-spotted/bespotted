import type { SearchSuggestion } from "../../../app/types";

// How long the last answered rows may stand in for a query whose places or
// people have not answered. A slow or hanging place search then shows what
// is known, with the loading row under it.
export const STALE_SUGGESTIONS_MS = 1200;

export type SuggestionView = {
  items: readonly SearchSuggestion[];
  // The rows belong to an earlier query; the new answer is on its way.
  stale: boolean;
  showEmpty: boolean;
  // A row after the rows, so it never pushes them down.
  showLoading: boolean;
};

export type FreshSuggestions = {
  items: readonly SearchSuggestion[];
  pending: boolean;
  emptyEligible: boolean;
  // Pending for longer than STALE_SUGGESTIONS_MS.
  waitedOut: boolean;
};

// What the suggestion panel shows while the person types. A query still
// waiting for places or people keeps the last answered rows in place, so the
// list never empties, says "no suggestions" or grows a loading row between
// two keys; the new rows replace them in one step. With nothing answered to
// keep, the rows known so far show with the loading row after them, where
// the places that come later are added.
export function suggestionView(answered: readonly SearchSuggestion[], fresh: FreshSuggestions): SuggestionView {
  if (!fresh.pending) {
    return { items: fresh.items, stale: false, showEmpty: fresh.emptyEligible && !fresh.items.length, showLoading: false };
  }
  if (answered.length && !fresh.waitedOut) return { items: answered, stale: true, showEmpty: false, showLoading: false };
  return { items: fresh.items, stale: false, showEmpty: false, showLoading: true };
}
