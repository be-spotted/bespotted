import React, { useEffect, useMemo, useState } from "react";
import { View, useWindowDimensions } from "react-native";

import type { AppLanguage, ProfileTab, SpotWithMetrics, UserProfile, UserSummary } from "../../app/types";
import { SHELL_COPY } from "../../i18n/shellCopy";
import type { BespottedApi } from "../../lib/api/client";
import { Button } from "../../ui/controls/Button";
import { EmptyState } from "../../ui/lists/EmptyState";
import { PostSkeleton } from "../../ui/lists/Skeleton";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { space } from "../../ui/tokens/webTokens";
import { createFeedVideoGate, spotIdsAroundViewport } from "../map/feed/feedVideoGate";
import { FEED_ROW_AVATAR, FEED_ROW_GAP, FEED_ROW_PADDING_X, FeedSpotItem, type FeedSpotItemContext } from "../map/view/FeedSpotItem";
import type { AppCopy } from "../map/view/viewTypes";
import { ProfilePeople } from "./ProfilePeople";
import { ScheduledSpotsSection } from "./ScheduledSpotsSection";

export type ProfileRowsContext = Omit<FeedSpotItemContext, "columnWidth" | "fullScreenOpen">;

export type ProfileContentProps = {
  api: BespottedApi;
  copy: AppCopy;
  currentUserId: string;
  demo: boolean;
  formatFeedTimestamp: (value: string) => string;
  hasMore: boolean;
  hasRows: boolean;
  language: AppLanguage;
  loading: boolean;
  loadingMore: boolean;
  onFollow: (userId: string, isFollowing: boolean) => void;
  onLoadMore: () => void;
  people: UserSummary[];
  profile: UserProfile;
  readOnlyGuest: boolean;
  rows: ProfileRowsContext;
  spots: SpotWithMetrics[];
  tab: ProfileTab;
};

// webapp ProfileContent: the Wpisy tab as the feed's post rows (with your
// waiting posts above them on your own profile), or the people tabs, then
// "Pokaż więcej" while there are more pages. A first load shows skeletons.
export function ProfileContent(props: ProfileContentProps) {
  const { copy, language, tab, spots } = props;
  const { colors } = useUiTheme();
  const { width } = useWindowDimensions();
  const [videoGate] = useState(() => createFeedVideoGate(spotIdsAroundViewport(spots, [0])));
  useEffect(() => videoGate.setOpenIds(spotIdsAroundViewport(spots, [0])), [spots, videoGate]);
  const columnWidth = width - FEED_ROW_PADDING_X * 2 - FEED_ROW_AVATAR - FEED_ROW_GAP;
  const rowCtx = useMemo<FeedSpotItemContext>(() => ({ ...props.rows, columnWidth, fullScreenOpen: false }), [columnWidth, props.rows]);

  if (props.loading && !props.hasRows) return <PostSkeleton label={SHELL_COPY[language].loading} rows={3} />;
  return (
    <>
      {tab === "spots" && props.profile.mine && !props.readOnlyGuest && !props.demo ? (
        <ScheduledSpotsSection api={props.api} language={language} userId={props.currentUserId} />
      ) : null}
      {tab === "spots" ? (
        spots.length ? (
          spots.map((spot) => (
            <View key={spot.id} style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <FeedSpotItem ctx={rowCtx} item={spot} timestampLabel={props.formatFeedTimestamp(spot.createdAt)} videoGate={videoGate} />
            </View>
          ))
        ) : (
          <EmptyState title={copy.noProfilePosts} />
        )
      ) : (
        <ProfilePeople
          copy={copy}
          language={language}
          profile={props.profile}
          tab={tab}
          people={props.people}
          onOpen={(userId) => void props.rows.openProfile(userId)}
          onFollow={props.onFollow}
        />
      )}
      {props.hasRows && props.hasMore ? (
        <View style={{ alignItems: "center", padding: space[3] }}>
          <Button mode="outlined" label={copy.loadMore} loading={props.loadingMore} disabled={props.loadingMore} onPress={props.onLoadMore} />
        </View>
      ) : null}
    </>
  );
}
