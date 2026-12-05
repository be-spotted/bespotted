import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

import { nearlySameArea, type FeedArea } from "./feedArea";

const PREVIEW_REST_MS = 150;

export type FeedAreaFollowInput = {
  activeHubId: string;
  composer: boolean;
  feedArea: FeedArea | null;
  feedAreaAvailable: boolean;
  feedFollowingOnly: boolean;
  getVisibleArea: () => FeedArea | null;
  placing: boolean;
  setFeedArea: Dispatch<SetStateAction<FeedArea | null>>;
};

// The feed follows the map area once the map rests (the caller decides when).
export function useFeedAreaFollow({ activeHubId, composer, feedArea, feedAreaAvailable, feedFollowingOnly, getVisibleArea, placing, setFeedArea }: FeedAreaFollowInput) {
  // The area the map came to rest on, shown from known posts until it is the
  // feed's area.
  const [feedPreviewArea, setFeedPreviewArea] = useState<FeedArea | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const showFeedArea = useCallback(() => {
    clearTimeout(previewTimerRef.current);
    setFeedPreviewArea(null);
    const area = getVisibleArea();
    if (!area) return;
    setFeedArea((current) => (current && nearlySameArea(current, area) ? current : area));
  }, [getVisibleArea, setFeedArea]);

  // The map came to rest after a move the feed will follow: the posts it
  // already holds there show before the feed's list is asked for. A map that
  // moves again within PREVIEW_REST_MS (a quick series of pans) shows nothing
  // in between.
  const previewFeedArea = useCallback(() => {
    clearTimeout(previewTimerRef.current);
    if (!feedAreaAvailable || placing || composer) return;
    const area = getVisibleArea();
    if (!area || (feedArea && nearlySameArea(feedArea, area))) return;
    previewTimerRef.current = setTimeout(() => {
      const now = getVisibleArea();
      if (!now || !nearlySameArea(now, area)) return;
      setFeedPreviewArea((current) => (current && nearlySameArea(current, area) ? current : area));
    }, PREVIEW_REST_MS);
  }, [composer, feedArea, feedAreaAvailable, getVisibleArea, placing]);

  useEffect(() => {
    clearTimeout(previewTimerRef.current);
    setFeedPreviewArea(null);
  }, [feedArea, placing, composer, activeHubId, feedFollowingOnly]);
  useEffect(() => () => clearTimeout(previewTimerRef.current), []);

  return { feedPreviewArea, previewFeedArea, showFeedArea };
}
