import { MAP_COPY } from "@shared/features/map/mapCopy";
import { LIST_EMPTY_COPY } from "@shared/i18n/listEmptyCopy";
import { SHELL_COPY } from "@shared/i18n/shellCopy";

import { NEARBY_HUB_ID } from "../../lib/config";
import { EmptyState } from "../../ui/EmptyState";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

// What the feed says when it has no posts: why, and the one way forward.
export function FeedEmpty({ ctx }: { ctx: MapCtx }) {
  const { t, loadSpots } = ctx;
  if (ctx.feedLoadFailed) {
    return (
      <EmptyState
        className="feed-empty"
        error
        title={MAP_COPY[ctx.language].feedLoadFailed}
        action={{ label: MAP_COPY[ctx.language].feedRetry, onClick: () => void loadSpots(false, true) }}
      />
    );
  }
  const emptyText = ctx.feedFollowingOnly
    ? t.noFollowingPosts
    : ctx.activeFeedArea
      ? SHELL_COPY[ctx.language].feedAreaEmpty
      : ctx.activeHubId === NEARBY_HUB_ID
        ? t.noResults
        : t.hubEmpty;
  // A guest cannot post, so an empty feed offers nothing to a guest.
  const action = ctx.feedFollowingOnly
    ? { label: LIST_EMPTY_COPY[ctx.language].showNearby, onClick: () => ctx.selectFeedAudience(false) }
    : ctx.readOnlyGuest
      ? undefined
      : { label: t.newSpot, onClick: ctx.startPlacing };
  return <EmptyState className="feed-empty" title={emptyText} action={action} />;
}
