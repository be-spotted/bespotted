import { useCallback, useRef } from "react";

import type { FeedCtx } from "./useFeedController";

type PlaceChoiceInput = Pick<FeedCtx, "applyPlaceSuggestion" | "locate">;

// Counts the times the person picked a new place for the map on purpose: a
// searched place, a post or a hub from search, locate, "show on map". The card
// row compares it when it comes back (useFeedCardFocus): a new pick wins over
// the map state the row remembers.
export function useMapPlaceChoice(c: PlaceChoiceInput) {
  const mapPlaceToken = useRef(0);
  const choseMapPlace = useCallback(() => {
    mapPlaceToken.current += 1;
  }, []);

  const { applyPlaceSuggestion: apply, locate: locateNow } = c;
  const applyPlaceSuggestion = useCallback(
    (...args: Parameters<typeof apply>) => {
      choseMapPlace();
      return apply(...args);
    },
    [apply, choseMapPlace],
  );
  const locate = useCallback(
    (...args: Parameters<typeof locateNow>) => {
      choseMapPlace();
      return locateNow(...args);
    },
    [choseMapPlace, locateNow],
  );

  return { applyPlaceSuggestion, choseMapPlace, locate, mapPlaceToken };
}
