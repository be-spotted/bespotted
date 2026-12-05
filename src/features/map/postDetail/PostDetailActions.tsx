import React from "react";
import { View } from "react-native";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { SHARE_COPY } from "../../../i18n/shareCopy";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space } from "../../../ui/tokens/webTokens";
import { ACTION_ICONS } from "../../spots/actions/actionIcons";
import { LikeButton } from "../../spots/actions/LikeButton";
import { PostActionButton } from "../../spots/actions/PostActionButton";
import { ReplyButton } from "../../spots/actions/ReplyButton";
import { SaveButton } from "../../spots/actions/SaveButton";

const BAR_MIN_HEIGHT = 56;

export type PostDetailActionsCopy = {
  reply: string;
  saveSpot: string;
  savedSpot: string;
  showOnMap: string;
  thank: string;
};

// The feed row's action row in the same order, with "Show on map" before
// save, framed by lines between the post and its replies (spotDetail.css
// .detail-action-bar). Your own post has the quiet heart with its count.
export function PostDetailActions({
  spot,
  copy,
  language,
  onLike,
  onReply,
  onShowOnMap,
  onSave,
  onShare,
}: {
  spot: SpotWithMetrics;
  copy: PostDetailActionsCopy;
  language: AppLanguage;
  onLike: () => void;
  onReply: () => void;
  onShowOnMap: () => void;
  onSave: () => void;
  onShare: () => void;
}) {
  const { colors } = useUiTheme();
  return (
    <View
      style={{
        minHeight: BAR_MIN_HEIGHT,
        paddingHorizontal: space[2],
        flexDirection: "row",
        alignItems: "center",
        gap: space[5],
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderColor: colors.border,
      }}
    >
      <LikeButton
        liked={!!spot.liked}
        own={!!spot.mine}
        label={copy.thank}
        count={spot.likesCount}
        language={language}
        onToggle={onLike}
      />
      <ReplyButton label={copy.reply} count={spot.repliesCount ?? 0} onPress={onReply} />
      <View style={{ marginLeft: "auto", flexDirection: "row", alignItems: "center" }}>
        <PostActionButton icon={ACTION_ICONS.showOnMap} label={copy.showOnMap} onPress={onShowOnMap} />
        <SaveButton saved={!!spot.saved} labels={{ save: copy.saveSpot, saved: copy.savedSpot }} onToggle={onSave} />
        <PostActionButton icon="share-variant-outline" label={SHARE_COPY[language].share} onPress={onShare} />
      </View>
    </View>
  );
}
