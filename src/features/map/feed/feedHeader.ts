import { profileHandleFor } from "../../../lib/text";

// The title is the selected feed's own tab label; a list narrowed to the map
// area says so under it (webapp useFormatters.ts).
export function feedHeaderText({
  activeHub,
  areaTitle,
  feedFollowingOnly,
  followingFeed,
  followingFeedSubtitle,
  inArea,
}: {
  activeHub: { title: string; subtitle: string };
  areaTitle: string;
  feedFollowingOnly: boolean;
  followingFeed: string;
  followingFeedSubtitle: string;
  inArea: boolean;
}) {
  return {
    feedHeaderTitle: feedFollowingOnly ? followingFeed : activeHub.title,
    feedHeaderSubtitle: inArea ? areaTitle : feedFollowingOnly ? followingFeedSubtitle : activeHub.subtitle,
  };
}

export function selectedAuthorText(
  selected:
    | {
        authorId: string;
        authorName: string;
        authorHandle?: string | null;
        authorAvatar?: string | null;
      }
    | null
    | undefined,
) {
  return {
    selectedAuthorHandle: selected
      ? selected.authorHandle
        ? `@${selected.authorHandle}`
        : profileHandleFor({
            id: selected.authorId,
            displayName: selected.authorName,
          })
      : "",
    selectedAvatarUrl: selected?.authorAvatar?.trim() || null,
  };
}
