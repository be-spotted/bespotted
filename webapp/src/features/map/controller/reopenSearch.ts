import { SEARCH_INPUT_ID } from "../../shell/NavRail";

export type SearchReopenCtx = {
  setSearchExpanded: (expanded: boolean) => void;
  setSearchFocused: (focused: boolean) => void;
  setSearchQuery: (query: string) => void;
};

// Back from a search result: the search comes back with the query that found
// it, its suggestions open and the field focused.
export function reopenSearch(c: SearchReopenCtx, query: string) {
  c.setSearchQuery(query);
  c.setSearchExpanded(true);
  c.setSearchFocused(true);
  requestAnimationFrame(() => document.getElementById(SEARCH_INPUT_ID)?.focus());
}
