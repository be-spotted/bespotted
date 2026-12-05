import { useCallback, useMemo, useRef } from "react";

import type { AppLanguage, HubSummary, Spot } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { NEARBY_HUB_ID } from "../../../lib/configConstants";
import { parseSpotTopics } from "../../spots/topics";
import {
  buildCommunityHubs,
  buildLocalTopicHubs,
  buildRemoteTopicHubs,
  pickFeaturedTopicHubs,
  resolveActiveHub,
  selectDisplayedSpots,
  stabilizeHubCounts,
} from "./feedHubs";
import { haversineKm, reuseSpotMetrics, type SpotMetricsEntry, withSpotMetrics } from "./spotMetrics";

export type FeedHubsInput = {
  activeHubId: string;
  demo: boolean;
  feedFollowingOnly: boolean;
  feedPosition?: [number, number] | null;
  followingIds: ReadonlySet<string>;
  readOnlyGuest: boolean;
  remoteHubs: HubSummary[];
  spots: Spot[];
  t: (typeof COPY)[AppLanguage];
  userPosition: [number, number] | null;
};

export function useFeedHubs({
  activeHubId,
  demo,
  feedFollowingOnly,
  feedPosition = null,
  followingIds,
  readOnlyGuest,
  remoteHubs,
  spots,
  t,
  userPosition,
}: FeedHubsInput) {
  const distanceKm = useCallback(
    (spot: Spot) => (userPosition ? haversineKm(spot, userPosition) : Number.POSITIVE_INFINITY),
    [userPosition],
  );
  const makeSpotWithMetrics = useCallback(
    (spot: Spot) => withSpotMetrics(spot, distanceKm(spot)),
    [distanceKm],
  );
  const metricsEntriesRef = useRef<ReadonlyMap<string, SpotMetricsEntry>>(new Map());
  const spotsWithMetrics = useMemo(() => {
    const { entries, list } = reuseSpotMetrics(spots, distanceKm, metricsEntriesRef.current);
    metricsEntriesRef.current = entries;
    return list;
  }, [spots, distanceKm]);
  const nearbySpots = useMemo(
    () =>
      feedPosition
        ? [...spotsWithMetrics].sort(
            (a, b) => haversineKm(a, feedPosition) - haversineKm(b, feedPosition),
          )
        : [...spotsWithMetrics].sort((a, b) => a.distanceKm - b.distanceKm),
    [feedPosition, spotsWithMetrics],
  );
  const knownHubCounts = useRef(new Map<string, number>());
  const communityHubs = useMemo(() => {
    const remote = buildRemoteTopicHubs(remoteHubs, t);
    const topicHubs = remote.length ? remote : buildLocalTopicHubs(spotsWithMetrics, t);
    return stabilizeHubCounts(
      buildCommunityHubs(spotsWithMetrics, topicHubs, t),
      activeHubId,
      activeHubId === NEARBY_HUB_ID && !feedFollowingOnly,
      knownHubCounts.current,
    );
  }, [activeHubId, feedFollowingOnly, remoteHubs, spotsWithMetrics, t]);
  const primaryFeedHubs = useMemo(
    () => communityHubs.filter((hub) => hub.kind !== "topic"),
    [communityHubs],
  );
  const featuredTopicHubs = useMemo(
    () => pickFeaturedTopicHubs(communityHubs, activeHubId),
    [activeHubId, communityHubs],
  );
  const featuredTopicKey = JSON.stringify(featuredTopicHubs.map((hub) => hub.topic));
  const featuredTopicRank = useMemo(
    () => new Map((JSON.parse(featuredTopicKey) as string[]).map((topic, index) => [topic, index] as const)),
    [featuredTopicKey],
  );
  const activeHub = useMemo(
    () => resolveActiveHub(communityHubs, activeHubId, t),
    [activeHubId, communityHubs, t],
  );
  // Zones measure from the person, so a searched area or no location has none.
  const feedZoned = !!userPosition && !feedPosition && activeHubId === NEARBY_HUB_ID;
  const displayedSpots = useMemo(
    () =>
      selectDisplayedSpots({
        activeHubId,
        followingOnlyIds: demo && feedFollowingOnly && !readOnlyGuest ? followingIds : null,
        nearbySpots,
        now: Date.now(),
        zoned: feedZoned,
      }),
    [activeHubId, demo, feedFollowingOnly, feedZoned, followingIds, nearbySpots, readOnlyGuest],
  );
  const spotsById = useMemo(
    () => new Map(spotsWithMetrics.map((spot) => [spot.id, spot])),
    [spotsWithMetrics],
  );
  const savedSpotsCount = useMemo(
    () => spotsWithMetrics.filter((spot) => spot.saved).length,
    [spotsWithMetrics],
  );

  return {
    activeHub,
    communityHubs,
    displayedSpots,
    distanceFromCoordinateKm: haversineKm,
    distanceKm,
    featuredTopicHubs,
    featuredTopicRank,
    makeSpotWithMetrics,
    nearbySpots,
    parseTopics: parseSpotTopics,
    primaryFeedHubs,
    savedSpotsCount,
    spotsById,
    spotsWithMetrics,
  };
}
