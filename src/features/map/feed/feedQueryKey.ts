import type { SpotListParams } from "../../../lib/api/types";
import { INITIAL_CENTER, MEETUPS_HUB_ID } from "../../../lib/configConstants";
import { topicFromHubId } from "../../../lib/text";
import type { FeedArea } from "./feedArea";

export type FeedQueryInput = {
  activeHubId: string;
  // The map area the feed follows; null for the list around the position.
  area: FeedArea | null;
  currentUserId: string | null | undefined;
  feedFollowingOnly: boolean;
  hideOfficialPosts: boolean;
  position: [number, number] | null;
  readOnlyGuest: boolean;
};

export type FeedQuery = {
  anchor: [number, number];
  followingOnly: boolean;
  // The audience, list and filter: every place of one list shares its map posts.
  base: string;
  // One in-memory cache entry per audience, list, rounded place, radius and filter.
  key: string;
};

export function feedQuery({ activeHubId, area, currentUserId, feedFollowingOnly, hideOfficialPosts, position, readOnlyGuest }: FeedQueryInput): FeedQuery {
  const followingOnly = readOnlyGuest ? false : feedFollowingOnly;
  // Without a chosen area or a device position the feed follows the place
  // the map opens on. Asking for no place at all returned the newest posts
  // from the whole country under the heading "nearby".
  const anchor = area?.center ?? position ?? INITIAL_CENTER;
  const viewer = readOnlyGuest ? "guest" : (currentUserId ?? "member");
  const kind = followingOnly ? "following" : activeHubId;
  const official = hideOfficialPosts ? "no-official" : "all";
  return {
    anchor,
    followingOnly,
    base: [viewer, kind, official].join(":"),
    key: [viewer, kind, `${anchor[0].toFixed(3)},${anchor[1].toFixed(3)}`, area?.radiusKm ?? "default", official].join(":"),
  };
}

export const feedQueryKey = (input: FeedQueryInput) => feedQuery(input).key;

// The first page's filters, in the order the API has always been asked with.
export function feedListParams(query: FeedQuery, { activeHubId, area, hideOfficialPosts }: Pick<FeedQueryInput, "activeHubId" | "area" | "hideOfficialPosts">) {
  const params: SpotListParams = { lat: query.anchor[1], lng: query.anchor[0] };
  if (area) params.radiusKm = area.radiusKm;
  if (query.followingOnly) params.followingOnly = true;
  if (hideOfficialPosts) params.hideOfficial = true;
  const topic = topicFromHubId(activeHubId);
  if (topic) params.topic = topic;
  if (activeHubId === MEETUPS_HUB_ID) params.meetupOnly = true;
  return params;
}
