import type { FeedArea } from "./feedArea";

export type FeedListIdentity = {
  activeHubId: string;
  feedFollowingOnly: boolean;
  activeFeedArea?: FeedArea | null;
};

// Which list the rows are: the same feed in the same area
// (webapp useFeedScrollMemory listKey).
export const feedListKey = (c: FeedListIdentity) =>
  [c.activeHubId, c.feedFollowingOnly ? "following" : "all", c.activeFeedArea ? c.activeFeedArea.center.join(",") : "near"].join("|");

// One FlatList shows every feed, so a list keeps the offset of the one before
// it unless it is moved. Each list left is remembered; a list opened anew (a
// #tag, a chip) starts at the top, a list returned to (Back) where it was.
export function createScrollMemory() {
  const offsets = new Map<string, number>();
  let restart = false;
  return {
    // The next list starts at the top even if it was seen before (a chip).
    restartNext() {
      restart = true;
    },
    switchList(from: string, fromOffset: number, to: string): number {
      if (fromOffset > 0) offsets.set(from, fromOffset);
      else offsets.delete(from);
      if (restart) {
        restart = false;
        offsets.delete(to);
      }
      return offsets.get(to) ?? 0;
    },
  };
}
