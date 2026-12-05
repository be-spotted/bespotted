import { useEffect, useRef, useState } from "react";

import type { SearchSuggestion } from "../../../app/types";

import { STALE_SUGGESTIONS_MS, suggestionView } from "./searchSuggestionView";

export function useSteadySuggestions(fresh: {
  query: string;
  items: readonly SearchSuggestion[];
  pending: boolean;
  emptyEligible: boolean;
}) {
  const answered = useRef<readonly SearchSuggestion[]>([]);
  const [waitedFor, setWaitedFor] = useState<string | null>(null);
  const { items, pending, query } = fresh;
  const view = suggestionView(answered.current, { ...fresh, waitedOut: pending && waitedFor === query });
  useEffect(() => {
    if (!pending) answered.current = items;
  }, [items, pending]);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setWaitedFor(query), STALE_SUGGESTIONS_MS);
    return () => clearTimeout(timer);
  }, [pending, query]);
  return view;
}
