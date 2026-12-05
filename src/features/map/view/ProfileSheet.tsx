import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import type { AppLanguage, ProfileTab, SpotWithMetrics, UserProfile, UserSummary } from "../../../app/types";
import { POST_VIEW_COPY } from "../../../i18n/postViewCopy";
import type { BespottedApi } from "../../../lib/api/client";
import { copyOrOriginal } from "../../../lib/imageSizes";
import { mediaUrlFor } from "../../../lib/media";
import { useOperationalFlags } from "../../../lib/OperationalFlagsProvider";
import { SHELL_COPY } from "../../../i18n/shellCopy";
import { useMotion } from "../../../ui/motion/motion";
import { duration } from "../../../ui/tokens/webTokens";
import { EmptyState } from "../../../ui/lists/EmptyState";
import { RowSkeleton } from "../../../ui/lists/Skeleton";
import { Tabs, type TabItem } from "../../../ui/lists/Tabs";
import { MoreMenuButton, type MenuItem } from "../../../ui/overlays/Menu";
import { Sheet, SheetHeader } from "../../../ui/overlays/Sheet";
import type { ChatPerson } from "../../messages/messageLogic";
import type { ProfilePaginationState } from "../../profile/profilePagination";
import { ProfileContent, type ProfileRowsContext } from "../../profile/ProfileContent";
import { ProfileHeader, type OpenProfilePhoto } from "../../profile/ProfileHeader";
import { PhotoViewer, usePhotoViewer } from "../../../ui/overlays/PhotoViewer";
import type { GoBackContext } from "../navigation/useLayerBack";
import { profilePlace, staysUnderPost } from "../profile/profileUnderPost";
import { postCountLabel } from "../spotPin";
import type { AppCopy, SpotAction } from "./viewTypes";

export type ProfileSheetContext = GoBackContext & {
  activeHubId: string;
  api: BespottedApi;
  askProfileReport: (profile: UserProfile) => void;
  blockProfile: (userId: string, isBlocked: boolean) => void | Promise<void>;
  bottomUiInset: number;
  closeTopicHub: () => void;
  currentUserId: string;
  demo: boolean;
  displayedProfile: UserProfile;
  displayedProfileAvatar: string | null | undefined;
  displayedProfileBio: string;
  displayedProfileCover: string | null | undefined;
  displayedProfileHandle: string;
  displayedProfileName: string;
  displayedProfileStatus: string;
  featuredTopicRank: ReadonlyMap<string, number>;
  followProfile: (userId: string, isFollowing: boolean) => void | Promise<void>;
  formatEventTag: (spot: SpotWithMetrics) => string;
  formatExpiresAt: (value?: string | null) => string;
  formatFeedDistance: (spot: Pick<SpotWithMetrics, "distanceKm">) => string;
  formatFeedTimestamp: (value: string) => string;
  guestProfilesMissing: boolean;
  language: AppLanguage;
  loadMoreProfileContent: () => void;
  messagesAvailable: boolean;
  messagesCopy: { write: string };
  openChat: (person: ChatPerson) => void;
  openProfile: (userId: string) => void | Promise<void>;
  openProfileEditor: () => void;
  openSpotDetail: (spot: SpotWithMetrics) => void;
  openTopicHub: (topic: string) => void;
  profileContentHasRows: boolean;
  profileContentLoading: boolean;
  profileLoadingMore: boolean;
  profileOpen: boolean;
  profilePagination: ProfilePaginationState;
  profilePeople: UserSummary[];
  profileSpots: SpotWithMetrics[];
  profileTab: ProfileTab;
  readOnlyGuest: boolean;
  selected: SpotWithMetrics | null;
  setProfileOpen: (open: boolean) => void;
  setProfileTab: (tab: ProfileTab) => void;
  shareSpot: SpotAction;
  t: AppCopy;
  toggleLike: SpotAction;
  toggleSave: SpotAction;
  topUiInset: number;
};

const LIST_END_ROOM = 28;

export function ProfileSheet({ ctx }: { ctx: ProfileSheetContext }) {
  const [leftForPost, setLeftForPost] = useState(false);
  const postOpen = !!ctx.selected;
  useEffect(() => {
    if (leftForPost && !staysUnderPost(leftForPost, ctx.profileOpen, postOpen)) setLeftForPost(false);
  }, [ctx.profileOpen, leftForPost, postOpen]);
  const place = profilePlace(ctx.profileOpen, leftForPost);
  if (!place) return null;
  const under = place === "underPost";
  return (
    <View
      collapsable={false}
      pointerEvents={under ? "none" : "box-none"}
      importantForAccessibility={under ? "no-hide-descendants" : "auto"}
      style={[StyleSheet.absoluteFill, under && styles.underPost]}
    >
      <ProfileScreen ctx={ctx} onLeaveForPost={setLeftForPost} />
    </View>
  );
}

// webapp ProfileSheet: someone's profile or your own, public for guests (the
// same buttons, each opening the sign-in prompt). Report and block wait in
// the header's "more" menu. A post, a #tag or a person opened from a row
// closes the profile first; Back brings it back (the layer stack's memory).
// A post grows over the profile it was opened from (profileUnderPost.ts).
function ProfileScreen({ ctx, onLeaveForPost }: { ctx: ProfileSheetContext; onLeaveForPost: (left: boolean) => void }) {
  const { t, language, displayedProfile: profile } = ctx;
  const flags = useOperationalFlags();
  const viewer = usePhotoViewer();
  const { reduced } = useMotion();
  // The name shows once: in the header only after the page's own name has
  // scrolled under it, or while the profile is still loading. Opacity only.
  const scrollY = useSharedValue(0);
  const nameBottom = useSharedValue(Number.POSITIVE_INFINITY);
  const partial = !!profile.partial;
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const titleStyle = useAnimatedStyle(() => {
    const shown = partial || scrollY.value >= nameBottom.value ? 1 : 0;
    return { opacity: reduced ? shown : withTiming(shown, { duration: duration.fast }) };
  }, [partial, reduced]);
  const openPhoto: OpenProfilePhoto = ({ uri, alt }) => viewer.open({ sources: [uri], alt, language });
  const writeVisible = ctx.messagesAvailable || (ctx.readOnlyGuest && flags.directMessagesEnabled);
  const tabs: TabItem<ProfileTab>[] = [
    { key: "spots", label: t.profilePosts },
    { key: "friends", label: t.friends },
    { key: "following", label: t.following },
  ];
  const moreItems: MenuItem[] = profile.mine
    ? []
    : [
        { key: "report", label: t.reportUser, icon: "flag-outline", onPress: () => ctx.askProfileReport(profile) },
        {
          key: "block",
          label: profile.isBlocked ? t.unblockProfile : t.blockProfile,
          icon: profile.isBlocked ? "account-cancel" : "account-cancel-outline",
          tone: profile.isBlocked ? undefined : "danger",
          onPress: () => void ctx.blockProfile(profile.id, profile.isBlocked),
        },
      ];

  // Drawn from the server's copies; the photo viewer opens the originals.
  const coverFull = ctx.displayedProfileCover ?? null;
  const coverPicture =
    profile.coverUrl && coverFull === mediaUrlFor(profile.coverUrl) ? mediaUrlFor(copyOrOriginal(profile.coverUrl, profile.coverMediumUrl)) : coverFull;
  const avatarFull = mediaUrlFor(ctx.displayedProfileAvatar) ?? null;
  const avatarPicture =
    profile.avatarUrl && ctx.displayedProfileAvatar === profile.avatarUrl
      ? mediaUrlFor(profile.avatarThumbUrl || profile.avatarSmallUrl || profile.avatarUrl)
      : avatarFull;

  const leave = ctx.setProfileOpen;
  const { activeHubId, api, currentUserId, demo, featuredTopicRank, formatEventTag, formatExpiresAt, formatFeedDistance, readOnlyGuest } = ctx;
  const latest = React.useRef(ctx);
  latest.current = ctx;
  const rows = useMemo<ProfileRowsContext>(
    () => ({
      activeHubId,
      api,
      closeTopicHub: () => latest.current.closeTopicHub(),
      currentUserId,
      demo,
      featuredTopicRank,
      formatEventTag,
      formatExpiresAt,
      formatFeedDistance,
      language,
      openProfile: (userId) => latest.current.openProfile(userId),
      openSpotDetail: (spot) => {
        onLeaveForPost(true);
        leave(false);
        latest.current.openSpotDetail(spot);
      },
      openTopicHub: (topic) => {
        leave(false);
        latest.current.openTopicHub(topic);
      },
      readOnlyGuest,
      shareSpot: (spot) => latest.current.shareSpot(spot),
      t,
      toggleLike: (spot) => latest.current.toggleLike(spot),
      toggleSave: (spot) => latest.current.toggleSave(spot),
    }),
    [activeHubId, api, currentUserId, demo, featuredTopicRank, formatEventTag, formatExpiresAt, formatFeedDistance, language, leave, onLeaveForPost, readOnlyGuest, t],
  );

  return (
    <Sheet label={t.profile}>
      <View style={{ flex: 1, paddingTop: ctx.topUiInset }}>
        <SheetHeader
          nav={{ kind: "back", language, onPress: ctx.goBack }}
          title={ctx.displayedProfileName || t.profile}
          subtitle={postCountLabel(profile.spotsCount, language)}
          titleStyle={titleStyle}
        >
          {!profile.mine ? <MoreMenuButton label={POST_VIEW_COPY[language].more} items={moreItems} /> : null}
        </SheetHeader>
        <Animated.ScrollView
          key={profile.id}
          keyboardShouldPersistTaps="handled"
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingBottom: ctx.bottomUiInset + LIST_END_ROOM }}
        >
          {/* Made from the posts while the server's copy loads, the profile
              does not know its cover yet: one placeholder row, then the header
              paints once, with or without its cover. */}
          {partial ? (
            <RowSkeleton label={SHELL_COPY[language].loading} shape="row" rows={1} />
          ) : (
            <ProfileHeader
              profile={profile}
              copy={t}
              language={language}
              name={ctx.displayedProfileName}
              handle={ctx.displayedProfileHandle}
              status={ctx.displayedProfileStatus}
              bio={ctx.displayedProfileBio}
              avatarPicture={avatarPicture}
              avatarFull={avatarFull}
              coverPicture={coverPicture}
              coverFull={coverFull}
              readOnlyGuest={readOnlyGuest}
              message={
                writeVisible
                  ? {
                      label: ctx.messagesCopy.write,
                      onPress: () =>
                        ctx.openChat({
                          userId: profile.id,
                          displayName: ctx.displayedProfileName,
                          handle: profile.handle ?? "",
                          avatarUrl: ctx.displayedProfileAvatar,
                        }),
                    }
                  : null
              }
              onEdit={ctx.openProfileEditor}
              onFollow={() => void ctx.followProfile(profile.id, profile.isFollowing)}
              onOpenPhoto={openPhoto}
              onNameBottom={(y) => {
                nameBottom.value = y;
              }}
            />
          )}
          {readOnlyGuest && ctx.guestProfilesMissing ? (
            <EmptyState title={t.profileGuestPrompt} />
          ) : (
            <>
              <Tabs tabs={tabs} current={ctx.profileTab} label={t.profile} onSelect={ctx.setProfileTab} />
              <ProfileContent
                api={api}
                copy={t}
                currentUserId={currentUserId}
                demo={demo}
                formatFeedTimestamp={ctx.formatFeedTimestamp}
                hasMore={ctx.profilePagination[ctx.profileTab].hasMore}
                hasRows={ctx.profileContentHasRows}
                language={language}
                loading={ctx.profileContentLoading}
                loadingMore={ctx.profileLoadingMore}
                onFollow={(userId, isFollowing) => void ctx.followProfile(userId, isFollowing)}
                onLoadMore={ctx.loadMoreProfileContent}
                people={ctx.profilePeople}
                profile={profile}
                readOnlyGuest={readOnlyGuest}
                rows={rows}
                spots={ctx.profileSpots}
                tab={ctx.profileTab}
              />
            </>
          )}
        </Animated.ScrollView>
      </View>
      <PhotoViewer photo={viewer.photo} onClose={viewer.close} />
    </Sheet>
  );
}

// Under the post's layer and its grow (PortalHost draws the profile above them).
const styles = StyleSheet.create({ underPost: { zIndex: -1 } });
