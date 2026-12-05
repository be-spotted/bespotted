import type { RefObject } from "react";
import { AppState } from "react-native";

import type { Spot } from "../../../app/types";
import type { FeedArea } from "./feedArea";
import { API_URL } from "../../../lib/config";
import type { LoadSpots } from "./feedLoad";
import { openLiveSpotStream } from "./liveSpotStream";
import { useLiveFeed, type LiveFeedPlatform } from "./useLiveFeed";

// In the background the stream is closed; back in front it opens again and the
// list is reloaded once, since changes made meanwhile were not heard.
const APP_LIVE_FEED: LiveFeedPlatform = {
  url: `${API_URL}/api/live/spots`,
  openStream: openLiveSpotStream,
  watch: (sync) => {
    let foreground = AppState.currentState !== "background";
    if (foreground) sync.start();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background" && foreground) {
        foreground = false;
        sync.stop();
      } else if (state === "active" && !foreground) {
        foreground = true;
        sync.start(true);
      }
    });
    return () => subscription.remove();
  },
};

type LiveSpotsInput = {
  activeFeedArea: FeedArea | null;
  demo: boolean;
  feedFollowingOnly: boolean;
  // [lng, lat] the feed is loaded around.
  feedPosition: [number, number] | null;
  loadSpots: LoadSpots;
  spotsRef: RefObject<Spot[]>;
};

export function useLiveSpots(c: LiveSpotsInput) {
  useLiveFeed(
    { activeFeedArea: c.activeFeedArea, demo: c.demo, feedFollowingOnly: c.feedFollowingOnly, loadSpots: c.loadSpots, position: c.feedPosition, spotsRef: c.spotsRef },
    APP_LIVE_FEED,
  );
}
