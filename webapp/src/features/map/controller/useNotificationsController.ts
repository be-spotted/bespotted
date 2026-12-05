import { useCallback, useRef } from "react";

import { useFeedNavigation } from "@shared/features/map/feed/useFeedNavigation";

import { feedBeforeTopic, type FeedChoice } from "@shared/features/map/navigation/phoneState";
import type { PanelsCtx } from "./useProfilePanelsWeb";

export function useNotificationsController(c: PanelsCtx) {
  const navigation = useFeedNavigation({
    ...c,
    flyToNotificationSpot: (spot) =>
      c.mapRef.current?.flyTo({ center: [spot.longitude, spot.latitude], duration: 500 }),
  });

  // The shared close always picks Okolica; the web returns to the feed the
  // topic list replaced.
  const latest = useRef(c);
  latest.current = c;
  const beforeTopic = useRef<FeedChoice | null>(null);
  const { closeTopicHub: closeToNearby, openTopicHub: openTopic } = navigation;

  const openTopicHub = useCallback(
    (topic: string) => {
      const { activeHubId, feedFollowingOnly } = latest.current;
      beforeTopic.current = feedBeforeTopic({ hubId: activeHubId, followingOnly: feedFollowingOnly }, beforeTopic.current);
      openTopic(topic);
    },
    [openTopic],
  );

  const closeTopicHub = useCallback(() => {
    closeToNearby();
    const before = beforeTopic.current;
    if (!before) return;
    latest.current.setFeedFollowingOnly(before.followingOnly);
    latest.current.setActiveHubId(before.hubId);
  }, [closeToNearby]);

  return { ...navigation, closeTopicHub, openTopicHub };
}

export type NotificationsCtx = PanelsCtx & ReturnType<typeof useNotificationsController>;
