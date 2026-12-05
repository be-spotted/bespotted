import type { ProfileTab, Spot, UserSummary } from "../../app/types";

export const PROFILE_PAGE_SIZE = 20;

export type ProfilePageState = {
  cursor: string | null;
  hasMore: boolean;
};

export type ProfilePaginationState = Record<ProfileTab, ProfilePageState>;

export function createProfilePaginationState(): ProfilePaginationState {
  return {
    spots: { cursor: null, hasMore: true },
    friends: { cursor: null, hasMore: true },
    following: { cursor: null, hasMore: true },
  };
}

export function cursorForProfilePage(
  tab: ProfileTab,
  items: Array<Pick<Spot, "id" | "createdAt"> | Pick<UserSummary, "id">>,
) {
  const lastItem = items.at(-1);
  if (!lastItem) return null;
  if (tab === "spots" && "createdAt" in lastItem) {
    return lastItem.createdAt;
  }
  return lastItem.id;
}

export function mergeProfilePage<T extends { id: string }>(
  current: T[],
  nextPage: T[],
) {
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of nextPage) byId.set(item.id, item);
  return Array.from(byId.values());
}
