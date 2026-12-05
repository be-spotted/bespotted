import type { AppLanguage, FeedHub, HubSummary, SpotWithMetrics } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { peopleLabel } from "../../../i18n/plural";
import {
  DISCOVERY_RADIUS_KM,
  FEED_ZONE_CLOSE_KM,
  FEED_ZONE_HERE_KM,
  LOCAL_HUB_RADIUS_KM,
  MEETUPS_HUB_ID,
  NEARBY_HUB_ID,
} from "../../../lib/configConstants";
import { hubIdForTopic, topicFromHubId, topicIconFor } from "../../../lib/text";
import { eventStartOf } from "../../spots/eventTime";

type AppCopy = (typeof COPY)[AppLanguage];
type HubCopy = Pick<
  AppCopy,
  | "hubForumSubtitle"
  | "hubMeetups"
  | "hubMeetupsSubtitle"
  | "hubNearby"
  | "hubNearbySubtitle"
  | "people"
  | "peopleFew"
  | "peopleOne"
>;
const hubScore = (hub: FeedHub) =>
  hub.score ??
  hub.postsCount * 4 + hub.activePeopleCount * 3 + hub.repliesCount * 2 + hub.likesCount;

export function buildLocalTopicHubs(spots: SpotWithMetrics[], t: HubCopy): FeedHub[] {
  const stats = new Map<
    string,
    {
      postsCount: number;
      repliesCount: number;
      likesCount: number;
      closestDistanceKm: number;
      authors: Set<string>;
    }
  >();
  for (const spot of spots) {
    if (Number.isFinite(spot.distanceKm) && spot.distanceKm > DISCOVERY_RADIUS_KM) continue;
    for (const topic of spot.topicList) {
      const current = stats.get(topic) ?? {
        postsCount: 0,
        repliesCount: 0,
        likesCount: 0,
        closestDistanceKm: Number.POSITIVE_INFINITY,
        authors: new Set<string>(),
      };
      current.postsCount += 1;
      current.repliesCount += spot.repliesCount ?? 0;
      current.likesCount += spot.likesCount ?? 0;
      current.closestDistanceKm = Math.min(current.closestDistanceKm, spot.distanceKm);
      current.authors.add(spot.authorId);
      stats.set(topic, current);
    }
  }
  return Array.from(stats.entries())
    .map(([topic, item]): FeedHub => {
      const activePeopleCount = item.authors.size;
      return {
        id: hubIdForTopic(topic),
        kind: "topic",
        title: `#${topic}`,
        subtitle: `${t.hubForumSubtitle} · ${peopleLabel(activePeopleCount, t)}`,
        topic,
        icon: topicIconFor(topic),
        postsCount: item.postsCount,
        activePeopleCount,
        repliesCount: item.repliesCount,
        likesCount: item.likesCount,
        distanceKm: Number.isFinite(item.closestDistanceKm) ? item.closestDistanceKm : null,
        radiusKm: DISCOVERY_RADIUS_KM,
        score:
          item.postsCount * 4 + activePeopleCount * 3 + item.repliesCount * 2 + item.likesCount,
      };
    })
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 10);
}

export const buildRemoteTopicHubs = (remoteHubs: HubSummary[], t: HubCopy): FeedHub[] =>
  remoteHubs
    .filter((hub) => hub.kind === "topic" && !!hub.topic)
    .map((hub) => ({
      ...hub,
      id: hub.id || hubIdForTopic(hub.topic ?? ""),
      kind: "topic" as const,
      icon: hub.icon || topicIconFor(hub.topic ?? ""),
      subtitle: hub.subtitle || `${t.hubForumSubtitle} · ${peopleLabel(hub.activePeopleCount, t)}`,
    }));

export function buildCommunityHubs(
  spots: SpotWithMetrics[],
  topicHubs: FeedHub[],
  t: HubCopy,
): FeedHub[] {
  const empty = { activePeopleCount: 0, repliesCount: 0, likesCount: 0 };
  return [
    {
      ...empty,
      id: NEARBY_HUB_ID,
      kind: "nearby",
      title: t.hubNearby,
      subtitle: t.hubNearbySubtitle,
      topic: null,
      icon: "map-marker-radius-outline",
      postsCount: spots.length,
      radiusKm: LOCAL_HUB_RADIUS_KM,
    },
    {
      ...empty,
      id: MEETUPS_HUB_ID,
      kind: "meetups",
      title: t.hubMeetups,
      subtitle: t.hubMeetupsSubtitle,
      topic: "meetup",
      icon: "account-group-outline",
      postsCount: spots.filter((spot) => spot.isMeetup).length,
    },
    ...topicHubs,
  ];
}

export function stabilizeHubCounts(
  hubs: FeedHub[],
  activeHubId: string,
  spotsAreUnfiltered: boolean,
  knownCounts: Map<string, number>,
): FeedHub[] {
  if (spotsAreUnfiltered) {
    for (const hub of hubs) {
      if (hub.kind !== "topic") knownCounts.set(hub.id, hub.postsCount);
    }
    return hubs;
  }
  return hubs.map((hub) => {
    const known = knownCounts.get(hub.id);
    return hub.kind === "topic" || hub.id === activeHubId || known === undefined
      ? hub
      : { ...hub, postsCount: known };
  });
}

export function pickFeaturedTopicHubs(communityHubs: FeedHub[], activeHubId: string) {
  const topicHubs = communityHubs.filter(
    (hub): hub is FeedHub & { topic: string } => hub.kind === "topic" && !!hub.topic,
  );
  const top = [...topicHubs]
    .sort((a, b) => hubScore(b) - hubScore(a) || a.title.localeCompare(b.title))
    .slice(0, 6);
  const activeTopic = topicFromHubId(activeHubId);
  const activeTopicHub = activeTopic ? topicHubs.find((hub) => hub.topic === activeTopic) : null;
  if (activeTopicHub && !top.some((hub) => hub.id === activeTopicHub.id)) {
    return [activeTopicHub, ...top.slice(0, 5)];
  }
  return top;
}

export function resolveActiveHub(communityHubs: FeedHub[], activeHubId: string, t: HubCopy): FeedHub {
  const hub = communityHubs.find((item) => item.id === activeHubId);
  if (hub) return hub;
  const topic = topicFromHubId(activeHubId);
  if (topic) {
    return {
      id: hubIdForTopic(topic),
      kind: "topic",
      title: `#${topic}`,
      subtitle: t.hubForumSubtitle,
      topic,
      icon: topicIconFor(topic),
      postsCount: 0,
      activePeopleCount: 0,
      repliesCount: 0,
      likesCount: 0,
    };
  }
  return communityHubs[0];
}

export type FeedZone = "here" | "close" | "farther";

export const feedZoneFor = (distanceKm: number): FeedZone =>
  distanceKm <= FEED_ZONE_HERE_KM ? "here" : distanceKm <= FEED_ZONE_CLOSE_KM ? "close" : "farther";

const createdAtMs = (spot: SpotWithMetrics) => new Date(spot.createdAt).getTime() || 0;

// Pure distance order shows the same posts on top every day. The two near
// zones lead with the newest post; the far one stays nearest first, so a
// page loaded later only adds to its end.
export function orderByDistanceZones(nearestFirst: SpotWithMetrics[]) {
  const zones: Record<FeedZone, SpotWithMetrics[]> = { here: [], close: [], farther: [] };
  for (const spot of nearestFirst) zones[feedZoneFor(spot.distanceKm)].push(spot);
  const newestFirst = (a: SpotWithMetrics, b: SpotWithMetrics) => createdAtMs(b) - createdAtMs(a);
  return [...zones.here.sort(newestFirst), ...zones.close.sort(newestFirst), ...zones.farther];
}

// The Events feed: coming events soonest first, then the ones under way,
// latest start first, then events with no known start, newest first. The
// server pages the feed in the same order (backend/src/routes/spots.rs), so a
// later page only adds to the end.
export function orderEvents<T extends SpotWithMetrics>(spots: T[], now: number): T[] {
  const rank = (spot: T): [number, number] => {
    const start = eventStartOf(spot);
    if (start === null) return [2, -createdAtMs(spot)];
    return start > now ? [0, start] : [1, -start];
  };
  const ranked = spots.map((spot) => ({ spot, rank: rank(spot) }));
  ranked.sort(
    (a, b) =>
      a.rank[0] - b.rank[0] ||
      a.rank[1] - b.rank[1] ||
      (a.spot.id < b.spot.id ? -1 : a.spot.id > b.spot.id ? 1 : 0),
  );
  return ranked.map((item) => item.spot);
}

export function selectDisplayedSpots({
  activeHubId,
  followingOnlyIds,
  nearbySpots,
  now,
  zoned = false,
}: {
  activeHubId: string;
  followingOnlyIds: ReadonlySet<string> | null;
  nearbySpots: SpotWithMetrics[];
  now: number;
  zoned?: boolean;
}) {
  const activeTopic = topicFromHubId(activeHubId);
  const list =
    activeHubId === MEETUPS_HUB_ID
      ? orderEvents(nearbySpots.filter((spot) => spot.isMeetup), now)
      : activeTopic
        ? nearbySpots.filter((spot) => spot.topicList.includes(activeTopic))
        : zoned
          ? orderByDistanceZones(nearbySpots)
          : nearbySpots;
  return followingOnlyIds
    ? list.filter((spot) => spot.mine || followingOnlyIds.has(spot.authorId))
    : list;
}
