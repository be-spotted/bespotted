import { useCallback, useState } from "react";

import { useStoreValue, valueStore } from "../../../lib/valueStore";

// The card row and the map point at each other on a phone (docs/UI_GUIDELINES.md
// "Phone"): the card in view marks its pin, and a tapped pin or "Show on map"
// asks the row for that post's card. A new request object each time, so the
// same post asked for again still moves the row.
export function useFeedCardMarks() {
  const [feedCardRequest, setFeedCardRequest] = useState<{ id: string } | null>(null);
  const requestFeedCard = useCallback((id: string) => setFeedCardRequest({ id }), []);
  return { feedCardRequest, requestFeedCard };
}

// The card in view. It changes at each swipe of the card row; only the map's
// marked pin draws it, so a swipe renders the map, not the map screen.
export const feedCardMark = valueStore<string | null>(null);
export const useFeedCardId = () => useStoreValue(feedCardMark);
