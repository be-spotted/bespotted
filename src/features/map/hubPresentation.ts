import type { FeedHub } from "../../app/types";

export const FOLLOWING_CHIP_ID = "following";

export type FeedChip = {
  id: string;
  title: string;
  subtitle: string;
  postsCount: number | null;
  active: boolean;
};

// Nearby, Events and Following form one single-choice group. A read-only guest
// follows nobody, so has no Following chip.
export function feedChips(
  hubs: FeedHub[],
  c: {
    activeHubId: string;
    feedFollowingOnly: boolean;
    readOnlyGuest: boolean;
    t: { followingFeed: string; followingFeedSubtitle: string };
  },
): FeedChip[] {
  const following = !c.readOnlyGuest && c.feedFollowingOnly;
  const chips: FeedChip[] = hubs
    .filter((hub) => hub.kind !== "topic")
    .map((hub) => ({
      id: hub.id,
      title: hub.title,
      subtitle: hub.subtitle,
      postsCount: hub.postsCount,
      active: !following && hub.id === c.activeHubId,
    }));
  if (c.readOnlyGuest) return chips;
  return [
    ...chips,
    {
      id: FOLLOWING_CHIP_ID,
      title: c.t.followingFeed,
      subtitle: c.t.followingFeedSubtitle,
      postsCount: null,
      active: following,
    },
  ];
}
