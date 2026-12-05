import { useCallback, useMemo, useRef } from "react";

import type { FeedSheetLevel, SpotWithMetrics } from "../../../app/types";

export type PinTapInput = {
  inFeedRow: (id: string) => boolean;
  feedCardId?: string | null;
  feedSheetLevel: FeedSheetLevel;
  openSpotDetail: (spot: SpotWithMetrics) => void;
  requestFeedCard?: (id: string) => void;
};

// A tap on a pin in the map state brings its card into the row; a tap on the
// pin of the card in view, or on a post the row does not hold, opens the post
// (docs/UI_GUIDELINES.md "Phone"). A tap that only came near a pin (`select`)
// brings its card too, but never opens a post.
export function usePinTap(input: PinTapInput) {
  const latest = useRef(input);
  latest.current = input;
  const select = useCallback((spot: SpotWithMetrics) => {
    const { inFeedRow, feedCardId, feedSheetLevel, requestFeedCard } = latest.current;
    const inRow = feedSheetLevel === "peek" && inFeedRow(spot.id);
    if (!requestFeedCard || !inRow || feedCardId === spot.id) return false;
    requestFeedCard(spot.id);
    return true;
  }, []);
  const press = useCallback(
    (spot: SpotWithMetrics) => {
      if (!select(spot)) latest.current.openSpotDetail(spot);
    },
    [select],
  );
  return useMemo(() => ({ press, select }), [press, select]);
}

// The pin grown on the map: in the map state, the pin of the card in view. An
// open post covers the map, so it marks nothing of its own.
export const markedPinId = (feedCardId: string | null | undefined, feedSheetLevel: FeedSheetLevel) =>
  feedSheetLevel === "peek" ? (feedCardId ?? null) : null;
