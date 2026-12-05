import type { RefObject } from "react";

import type { Spot } from "@shared/app/types";
import type { LoadSpots } from "@shared/features/map/feed/feedLoad";
import { useLiveFeed } from "@shared/features/map/feed/useLiveFeed";

import { API_URL } from "../../../lib/config";
import { browserLiveFeed } from "./liveEventSource";

const LIVE_FEED = browserLiveFeed(`${API_URL}/api/live/spots`);

type LiveSpotsInput = {
  activeFeedArea: { center: [number, number]; radiusKm: number } | null;
  demo: boolean;
  feedFollowingOnly: boolean;
  loadSpots: LoadSpots;
  sharedPosition: [number, number] | null;
  spotsRef: RefObject<Spot[]>;
};

export function useLiveSpots(c: LiveSpotsInput) {
  useLiveFeed(
    {
      activeFeedArea: c.activeFeedArea,
      demo: c.demo,
      feedFollowingOnly: c.feedFollowingOnly,
      loadSpots: c.loadSpots,
      position: c.sharedPosition,
      spotsRef: c.spotsRef,
    },
    LIVE_FEED,
  );
}
