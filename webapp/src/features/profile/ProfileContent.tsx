import React from "react";

import { SHELL_COPY } from "@shared/i18n/shellCopy";

import { Button } from "../../ui/controls";
import { EmptyState } from "../../ui/EmptyState";
import { PostSkeleton } from "../../ui/PostSkeleton";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { FeedSpotItem } from "../map/FeedSpotItem";
import { ProfilePeople } from "./ProfilePeople";
import { ScheduledSpotsSection } from "./ScheduledSpotsSection";

// Port of profile/ProfileContent: posts tab and people tabs.
export function ProfileContent({ ctx }: { ctx: MapCtx }) {
  const { t, profileTab, profileSpots } = ctx;
  const accountActionsVisible = !ctx.readOnlyGuest;
  if (ctx.profileContentLoading && !ctx.profileContentHasRows) {
    return <PostSkeleton label={SHELL_COPY[ctx.language].loading} rows={3} />;
  }
  return (
    <>
      {profileTab === "spots" && ctx.displayedProfile.mine && accountActionsVisible && !ctx.demo ? (
        <ScheduledSpotsSection
          api={ctx.api}
          language={ctx.language}
          userId={ctx.currentUserId}
          onMessage={(message) => ctx.setSnack(message)}
        />
      ) : null}
      {profileTab === "spots" ? (
        profileSpots.length ? (
          profileSpots.map((spot) => (
            <React.Fragment key={spot.id}>
              <FeedSpotItem ctx={ctx} item={spot} onLeave={() => ctx.setProfileOpen(false)} />
              <hr className="feed-divider" />
            </React.Fragment>
          ))
        ) : (
          <EmptyState title={t.noProfilePosts} />
        )
      ) : (
        <ProfilePeople ctx={ctx} />
      )}
      {ctx.profileContentHasRows && ctx.profilePagination[profileTab].hasMore ? (
        <div className="profile-load-more">
          <Button
            mode="outlined"
            loading={ctx.profileLoadingMore}
            disabled={ctx.profileLoadingMore}
            onClick={ctx.loadMoreProfileContent}
          >
            {t.loadMore}
          </Button>
        </div>
      ) : null}
    </>
  );
}
