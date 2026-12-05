import type { SearchSuggestion } from "../../../app/types";
import { hubIdForTopic } from "../../../lib/text";

// A person or a post opens a layer over the search, so Back from it shows the
// search again with the query that found it (docs/UI_GUIDELINES.md, "Back
// from a search result returns to the search").
export const returnsToSearch = (suggestion: Pick<SearchSuggestion, "kind">) =>
  suggestion.kind === "profile" || suggestion.kind === "spot";

export type SearchList = { kind: "topic" | "hub"; id: string };

// A topic or a place's posts open a list in the feed instead of a layer; a
// place that holds no posts only moves the map.
export const searchListOf = (suggestion: SearchSuggestion): SearchList | null => {
  if (suggestion.kind === "topic") return { kind: "topic", id: hubIdForTopic(suggestion.topic) };
  if (suggestion.kind === "hub" && suggestion.spots.length) return { kind: "hub", id: suggestion.id };
  return null;
};
