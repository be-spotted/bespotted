import React, { useCallback } from "react";

import type { SpotWithMetrics } from "../../../app/types";
import { topicFromHubId } from "../../../lib/text";
import { SpotTopicPills } from "../view/SpotTopicPills";

export type SpotPresentationInput = {
  activeHubId: string;
  closeTopicHub: () => void;
  featuredTopicRank: ReadonlyMap<string, number>;
  openTopicHub: (topic: string) => void;
};

export function useSpotPresentation({
  activeHubId,
  closeTopicHub,
  featuredTopicRank,
  openTopicHub,
}: SpotPresentationInput) {
  const topTagLine = (spot: SpotWithMetrics) =>
    spot.topicList.length ? spot.topicList.slice(0, 3).join(" · ") : "";

  const renderTopicPills = useCallback((spot: SpotWithMetrics, options?: { expanded?: boolean }) => {
    if (!spot.topicList.length) return null;
    const activeTopic = topicFromHubId(activeHubId);
    const topics = options?.expanded
      ? spot.topicList.slice(0, 5)
      : spot.topicList
          .filter((topic) => featuredTopicRank.has(topic) || (activeTopic && topic === activeTopic))
          .sort(
            (a, b) =>
              (featuredTopicRank.get(a) ?? Number.MAX_SAFE_INTEGER) -
              (featuredTopicRank.get(b) ?? Number.MAX_SAFE_INTEGER),
          )
          .slice(0, 2);
    if (!topics.length) return null;
    // Tapping the active tag again leaves its feed.
    const pressTopic = (topic: string) => (topic === activeTopic ? closeTopicHub() : openTopicHub(topic));
    return <SpotTopicPills activeTopic={activeTopic} topics={topics} onPress={pressTopic} />;
  }, [activeHubId, closeTopicHub, featuredTopicRank, openTopicHub]);

  return { renderTopicPills, topTagLine };
}
