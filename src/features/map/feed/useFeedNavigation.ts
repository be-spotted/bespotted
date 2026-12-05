import { useCallback, useMemo, useRef } from "react";

import type {
  AppLanguage,
  NotificationItem,
  Reply,
  Spot,
  SpotWithMetrics,
} from "../../../app/types";
import type { BespottedApi } from "../../../lib/api/client";
import { NEARBY_HUB_ID } from "../../../lib/configConstants";
import { hubIdForTopic } from "../../../lib/text";
import { normalizeSpotList } from "../../spots/storage";
import { FOLLOWING_CHIP_ID } from "../hubPresentation";
import { MAP_COPY } from "../mapCopy";
import { spotFailureCopy } from "../spotDetail/spotFailureCopy";
import { feedBeforeTopic, type FeedChoice } from "../navigation/phoneState";
import type { TrackEvent } from "../session/useMapSession";
import { threadReplies } from "./threadReplies";

type StateSetter<T> = (value: T | ((previous: T) => T)) => void;

export type FeedNavigationInput = {
  activeHubId: string;
  api: BespottedApi;
  demo: boolean;
  feedFollowingOnly: boolean;
  language: AppLanguage;
  flyToNotificationSpot: (spot: SpotWithMetrics) => void;
  makeSpotWithMetrics: (spot: Spot) => SpotWithMetrics;
  notificationsOpen: boolean;
  readOnlyGuest: boolean;
  replies: Reply[];
  requireAuth: (reason: string) => boolean;
  setActiveHubId: (hubId: string) => void;
  setFeedFollowingOnly: (followingOnly: boolean) => void;
  setNotificationsOpen: (open: boolean) => void;
  setReplyTarget: (reply: Reply | null) => void;
  setReplying: (spot: SpotWithMetrics | null) => void;
  setSelected: (spot: SpotWithMetrics | null) => void;
  setSnack: (message: string) => void;
  setSpots: StateSetter<Spot[]>;
  // The app starts the new feed's load with the switch (useSpotFeed).
  startFeedSwitch?: (hubId: string, followingOnly: boolean) => void;
  track: TrackEvent;
};

export function useFeedNavigation({
  activeHubId,
  api,
  demo,
  feedFollowingOnly,
  flyToNotificationSpot,
  language,
  makeSpotWithMetrics,
  notificationsOpen,
  readOnlyGuest,
  replies,
  requireAuth,
  setActiveHubId,
  setFeedFollowingOnly,
  setNotificationsOpen,
  setReplyTarget,
  setReplying,
  setSelected,
  setSnack,
  setSpots,
  startFeedSwitch,
  track,
}: FeedNavigationInput) {
  const spotRequestRef = useRef(0);
  const notificationsOpenRef = useRef(notificationsOpen);
  if (notificationsOpenRef.current && !notificationsOpen) spotRequestRef.current += 1;
  notificationsOpenRef.current = notificationsOpen;
  const showNotificationSpot = (target: Spot, kind: string) => {
    const normalized = normalizeSpotList([target])[0];
    if (!normalized) return;
    const spot = makeSpotWithMetrics(normalized);
    setSpots((previous) => normalizeSpotList([normalized, ...previous]));
    setNotificationsOpen(false);
    setSelected(spot);
    setReplying(null);
    setReplyTarget(null);
    flyToNotificationSpot(spot);
    track("notification_spot_opened", { notification_kind: kind });
  };

  // A moderation notice carries no spot, only the id of its post when that is
  // still visible. The post is fetched, so hidden or removed ones fail softly.
  const openNotificationSpot = (notification: NotificationItem) => {
    const requestId = ++spotRequestRef.current;
    if (notification.spot) {
      showNotificationSpot(notification.spot, notification.kind);
      return;
    }
    const spotId = notification.moderation?.spotId;
    if (!spotId || demo) return;
    void api.spots
      .get(spotId, { guest: readOnlyGuest })
      .then((loaded) => {
        if (requestId !== spotRequestRef.current || !notificationsOpenRef.current) return;
        showNotificationSpot(loaded, notification.kind);
      })
      .catch((error: unknown) => {
        if (requestId !== spotRequestRef.current || !notificationsOpenRef.current) return;
        setSnack(MAP_COPY[language][spotFailureCopy(error)]);
      });
  };

  const openHub = useCallback(
    (hubId: string, source: "rail" | "topic" | "topic_close") => {
      if (source === "topic") setFeedFollowingOnly(false);
      setActiveHubId(hubId);
      setSelected(null);
      setReplying(null);
      setReplyTarget(null);
      track("hub_selected", { hub_id: hubId, source });
    },
    [setActiveHubId, setFeedFollowingOnly, setReplyTarget, setReplying, setSelected, track],
  );

  const selectFeedAudience = useCallback(
    (followingOnly: boolean) => {
      if (readOnlyGuest || requireAuth("guest_feed_audience")) return;
      setFeedFollowingOnly(followingOnly);
      track("feed_audience_changed", { audience: followingOnly ? "following" : "nearby" });
    },
    [readOnlyGuest, requireAuth, setFeedFollowingOnly, track],
  );

  const selectFeedChip = useCallback(
    (chipId: string) => {
      if (chipId !== FOLLOWING_CHIP_ID) {
        startFeedSwitch?.(chipId, false);
        setFeedFollowingOnly(false);
        openHub(chipId, "rail");
        return;
      }
      if (readOnlyGuest || requireAuth("guest_feed_audience")) return;
      startFeedSwitch?.(NEARBY_HUB_ID, true);
      setActiveHubId(NEARBY_HUB_ID);
      setFeedFollowingOnly(true);
      track("feed_audience_changed", { audience: "following" });
    },
    [openHub, readOnlyGuest, requireAuth, setActiveHubId, setFeedFollowingOnly, startFeedSwitch, track],
  );

  // Closing a topic list returns to the feed it replaced (Wydarzenia stays
  // Wydarzenia), also after one topic opened another.
  const current = useRef<FeedChoice>({ hubId: activeHubId, followingOnly: feedFollowingOnly });
  current.current = { hubId: activeHubId, followingOnly: feedFollowingOnly };
  const feedBefore = useRef<FeedChoice | null>(null);

  const openTopicHub = useCallback(
    (topic: string) => {
      feedBefore.current = feedBeforeTopic(current.current, feedBefore.current);
      openHub(hubIdForTopic(topic), "topic");
    },
    [openHub],
  );

  const closeTopicHub = useCallback(() => {
    const back = feedBefore.current ?? { hubId: NEARBY_HUB_ID, followingOnly: false };
    feedBefore.current = null;
    openHub(back.hubId, "topic_close");
    setFeedFollowingOnly(back.followingOnly);
  }, [openHub, setFeedFollowingOnly]);

  const threadedReplies = useMemo(() => threadReplies(replies), [replies]);

  return {
    closeTopicHub,
    openHub,
    openNotificationSpot,
    openTopicHub,
    selectFeedAudience,
    selectFeedChip,
    threadedReplies,
  };
}
