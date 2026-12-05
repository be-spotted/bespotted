import React, { useRef } from "react";
import { Text, View, type GestureResponderEvent } from "react-native";
import { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import type { BespottedApi } from "../../../lib/api/client";
import { copyOrOriginal } from "../../../lib/imageSizes";
import { mediaUrlFor, spotMediaFor } from "../../../lib/media";
import { SHARE_COPY } from "../../../i18n/shareCopy";
import { AnimatedPressable } from "../../../ui/controls/AnimatedPressable";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space, type } from "../../../ui/tokens/webTokens";
import { LikeButton } from "../../spots/actions/LikeButton";
import { PostActionButton } from "../../spots/actions/PostActionButton";
import { AuthorAvatar } from "../../spots/AuthorAvatar";
import { forgetTap, isSecondTap, rememberTap } from "../../spots/postDoubleTap";
import { PostText } from "../../spots/PostText";
import { useTopReply } from "../../spots/useTopReply";
import type { FeedVideoGate } from "../feed/feedVideoGate";
import { FeedSpotMedia } from "./FeedSpotMedia";
import { cancelPreloadHold, preloadOnHold } from "../../spots/postPreload";
import { FeedSpotStatus, FeedSpotTags } from "./FeedSpotDetails";
import { ThreadLineDown, TopReplyPlaceholder, TopReplyPreview } from "./TopReplyPreview";
import type { AppCopy, SpotAction } from "./viewTypes";
import { growPostFrom } from "../postDetail/growPostFrom";

export const FEED_ROW_AVATAR = 40;
export const FEED_ROW_PADDING_X = space[4];
export const FEED_ROW_GAP = space[3];
const TEXT_LINES = 8;
const ROW_PADDING = { paddingVertical: space[3], paddingHorizontal: FEED_ROW_PADDING_X };

export type FeedSpotItemContext = {
  activeHubId: string;
  api: BespottedApi;
  closeTopicHub: () => void;
  // The row's content column, right of the avatar: photos fit it.
  columnWidth: number;
  currentUserId: string;
  demo: boolean;
  featuredTopicRank: ReadonlyMap<string, number>;
  formatEventTag: (spot: SpotWithMetrics) => string;
  formatExpiresAt: (value?: string | null) => string;
  formatFeedDistance: (spot: Pick<SpotWithMetrics, "distanceKm">) => string;
  fullScreenOpen: boolean;
  language: AppLanguage;
  openProfile: (userId: string) => void | Promise<void>;
  openSpotDetail: (spot: SpotWithMetrics) => void;
  openTopicHub: (topic: string) => void;
  readOnlyGuest: boolean;
  shareSpot: SpotAction;
  t: AppCopy;
  toggleLike: SpotAction;
  toggleSave: SpotAction;
};

type FeedSpotItemProps = {
  ctx: FeedSpotItemContext;
  item: SpotWithMetrics;
  timestampLabel: string;
  videoGate: FeedVideoGate;
};

const tapOf = (event: GestureResponderEvent) => ({ at: Date.now(), x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });

// webapp/src/features/map/FeedSpotItem.tsx: one post of the list, modeled on
// an X post. A tap anywhere but a control opens the post at once; a second
// tap soon after on the same post thanks for it (postDoubleTap.ts), also when
// it lands in the post the first tap opened. The reply button and the reply
// preview open the post too, whose replies sit under it.
export const FeedSpotItem = React.memo(function FeedSpotItem({ ctx, item, timestampLabel, videoGate }: FeedSpotItemProps) {
  const { colors } = useUiTheme();
  const { t, language } = ctx;
  const anonymous = !!item.isAnonymous;
  const replies = item.repliesCount ?? 0;
  const { reply: topReply, pending: topReplyPending } = useTopReply(ctx, item);
  const rowRef = useRef<View>(null);
  // The pressed row's shade is drawn on the UI thread: as React state it
  // rendered the row before the tap could open its post.
  const pressed = useSharedValue(false);
  const pressedStyle = useAnimatedStyle(() => ({ backgroundColor: pressed.value ? colors.surfaceHover : "transparent" }), [colors.surfaceHover]);
  // The post grows out of the row it was opened from.
  const open = () => {
    growPostFrom(rowRef, 0);
    ctx.openSpotDetail(item);
  };
  // Only the presses that open the post preload it, not thanks, save or share.
  const preload = () => preloadOnHold(item);
  const openAuthor = () => void ctx.openProfile(item.authorId);
  const onTap = (event: GestureResponderEvent) => {
    const tap = tapOf(event);
    if (!isSecondTap(item.id, tap, ["row"])) {
      rememberTap(item.id, "row", tap);
      open();
      return;
    }
    forgetTap();
    if (!item.mine) void ctx.toggleLike(item);
  };
  const handle = !anonymous && item.authorHandle ? ` · @${item.authorHandle}` : null;
  const rest = [timestampLabel, Number.isFinite(item.distanceKm) ? ctx.formatFeedDistance(item) : null]
    .filter(Boolean)
    .map((part) => ` · ${part}`)
    .join("");
  const thread = !!topReply || topReplyPending;
  const secondary = [type.body, { color: colors.textSecondary }];

  return (
    <AnimatedPressable
      ref={rowRef}
      accessibilityRole="button"
      accessibilityLabel={`${anonymous ? t.anonymousPost : item.authorName}: ${item.caption}`}
      onPress={onTap}
      onPressIn={() => {
        pressed.value = true;
        preload();
      }}
      onPressOut={() => {
        pressed.value = false;
        cancelPreloadHold();
      }}
      style={[ROW_PADDING, pressedStyle]}
    >
      <View style={{ flexDirection: "row", gap: FEED_ROW_GAP }}>
        <View style={{ width: FEED_ROW_AVATAR, alignItems: "center" }}>
          <AuthorAvatar
            author={
              anonymous
                ? { anonymous: true, label: t.anonymousPost }
                : { name: item.authorName, avatarUri: mediaUrlFor(copyOrOriginal(item.authorAvatar, item.authorAvatarSmallUrl)) }
            }
            size={FEED_ROW_AVATAR}
            open={anonymous ? undefined : { label: t.openProfile, onOpen: openAuthor }}
          />
          {thread ? <ThreadLineDown /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline" }}>
            {anonymous ? (
              <Text numberOfLines={1} style={[type.body, { flexShrink: 1, fontWeight: "700", color: colors.textPrimary }]}>
                {t.anonymousAuthor}
              </Text>
            ) : (
              <Text
                accessibilityRole="link"
                numberOfLines={1}
                onPress={openAuthor}
                suppressHighlighting
                style={[type.body, { flexShrink: 1, fontWeight: "700", color: colors.textPrimary }]}
              >
                {item.authorName}
              </Text>
            )}
            {handle ? (
              <Text numberOfLines={1} style={[secondary, { flexShrink: 1_000_000 }]}>
                {handle}
              </Text>
            ) : null}
            <Text numberOfLines={1} style={[secondary, { flexShrink: 0 }]}>
              {rest}
            </Text>
          </View>
          <PostText
            text={item.caption}
            mentions={item.mentions}
            numberOfLines={TEXT_LINES}
            onPress={onTap}
            onPressIn={preload}
            onPressOut={cancelPreloadHold}
            onOpenProfile={(userId) => void ctx.openProfile(userId)}
            onOpenTopic={ctx.openTopicHub}
            style={[type.body, { marginTop: 2, color: colors.textPrimary }]}
          />
          <FeedSpotStatus ctx={ctx} spot={item} />
          <FeedSpotTags ctx={ctx} spot={item} />
          <FeedSpotMedia
            spot={item}
            gate={videoGate}
            language={language}
            columnWidth={ctx.columnWidth}
            onPress={onTap}
            onPressIn={preload}
            onPressOut={cancelPreloadHold}
            paused={spotMediaFor(item)?.kind === "video" && ctx.fullScreenOpen}
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[5], marginTop: space[1], marginHorizontal: -space[2], marginBottom: -space[2] }}>
            <LikeButton
              liked={!!item.liked}
              own={!!item.mine}
              label={t.thank}
              count={item.likesCount}
              language={language}
              onToggle={() => void ctx.toggleLike(item)}
            />
            <PostActionButton icon="comment-outline" label={t.reply} count={replies} onPress={open} />
            <View style={{ flexDirection: "row", marginLeft: "auto" }}>
              <PostActionButton
                icon={item.saved ? "bookmark" : "bookmark-outline"}
                label={item.saved ? t.savedSpot : t.saveSpot}
                active={!!item.saved}
                onPress={() => void ctx.toggleSave(item)}
              />
              <PostActionButton icon="share-variant-outline" label={SHARE_COPY[language].share} onPress={() => void ctx.shareSpot(item)} />
            </View>
          </View>
        </View>
      </View>
      {topReply ? (
        <TopReplyPreview reply={topReply} label={t.reply} onOpen={open} />
      ) : topReplyPending ? (
        <TopReplyPlaceholder />
      ) : null}
    </AnimatedPressable>
  );
});
