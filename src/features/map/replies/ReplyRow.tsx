import React from "react";
import { Pressable, Text, View } from "react-native";

import type { AppLanguage, ReplyThreadItem } from "../../../app/types";
import { copyOrOriginal } from "../../../lib/imageSizes";
import { mediaUrlFor } from "../../../lib/media";
import type { MenuItem } from "../../../ui/overlays/Menu";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space, type } from "../../../ui/tokens/webTokens";
import { SUPPORT_COPY } from "../../moderation/supportCopy";
import { AuthorAvatar } from "../../spots/AuthorAvatar";
import { ACTION_ICONS } from "../../spots/actions/actionIcons";
import { LikeButton } from "../../spots/actions/LikeButton";
import { PostMoreButton } from "../../spots/actions/PostMoreButton";
import { ReplyButton } from "../../spots/actions/ReplyButton";
import { PostText } from "../../spots/PostText";
import { replyMetaParts, type ReplyThreadPlace } from "./replyRowRules";

// spotDetail.css .reply and thread.css: a 28px avatar, 10 apart from the
// bubble; an answer is indented 38 and hangs off its parent by the 2px line
// through the centre of the parent's avatar, with a rounded elbow into its own.
const AVATAR = 28;
const ROW = { top: 16, side: 16, bottom: 10, gap: 10, nestedIndent: 38, nestedTop: 4 } as const;
const LINE = { width: 2, left: 29, nestedLeft: -9, elbowWidth: 21, elbowHeight: 18 } as const;
// posts.css .post-actions.reply-actions: the first glyph lines up with the bubble.
const ACTIONS_OUTSET = -7;

export type ReplyRowCopy = {
  deleteReply: string;
  edited: string;
  editReply: string;
  more: string;
  openProfile: string;
  postAuthor: string;
  reply: string;
  reportReply: string;
  thank: string;
};

// webapp/src/features/spots/ReplyRow.tsx: one reply in the open post, its
// bubble with the author line and the text, the compact action row under it.
export function ReplyRow({
  item,
  place,
  own,
  byPostAuthor,
  time,
  copy,
  language,
  onOpenProfile,
  onOpenTopic,
  onLike,
  onReply,
  onEdit,
  onDelete,
  onReport,
}: {
  item: ReplyThreadItem;
  place: ReplyThreadPlace;
  own: boolean;
  byPostAuthor: boolean;
  time: string;
  copy: ReplyRowCopy;
  language: AppLanguage;
  onOpenProfile: (userId: string) => void;
  onOpenTopic: (topic: string) => void;
  onLike: () => void;
  onReply: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReport: () => void;
}) {
  const { colors } = useUiTheme();
  const nested = item.depth > 0;
  const openAuthor = () => onOpenProfile(item.authorId);
  const meta = replyMetaParts({
    byPostAuthor: byPostAuthor ? copy.postAuthor : null,
    time,
    edited: item.editedAt ? copy.edited : null,
  });
  const moreItems: MenuItem[] = own
    ? [
        { key: "edit", label: copy.editReply, icon: ACTION_ICONS.edit, onPress: onEdit },
        { key: "delete", label: copy.deleteReply, icon: ACTION_ICONS.delete, tone: "danger", onPress: onDelete },
      ]
    : [{ key: "report", label: copy.reportReply, icon: ACTION_ICONS.report, onPress: onReport }];
  const line = { position: "absolute", width: LINE.width, backgroundColor: colors.borderStrong } as const;
  const lineLeft = nested ? LINE.nestedLeft : LINE.left;

  return (
    <View
      style={{
        flexDirection: "row",
        gap: ROW.gap,
        paddingTop: nested ? ROW.nestedTop : ROW.top,
        paddingHorizontal: ROW.side,
        paddingBottom: ROW.bottom,
        marginLeft: nested ? ROW.nestedIndent : 0,
      }}
    >
      {place === "parent" ? <View style={[line, { left: lineLeft, top: ROW.top + AVATAR + space[1], bottom: 0 }]} /> : null}
      {place === "child" ? <View style={[line, { left: lineLeft, top: 0, bottom: 0 }]} /> : null}
      {place === "child" || place === "last" ? (
        <View
          style={{
            position: "absolute",
            left: lineLeft,
            top: 0,
            width: LINE.elbowWidth,
            height: LINE.elbowHeight,
            borderLeftWidth: LINE.width,
            borderBottomWidth: LINE.width,
            borderColor: colors.borderStrong,
            borderBottomLeftRadius: radius.md,
          }}
        />
      ) : null}
      <AuthorAvatar
        author={{ name: item.authorName, avatarUri: mediaUrlFor(copyOrOriginal(item.authorAvatar, item.authorAvatarSmallUrl)) }}
        size={AVATAR}
        open={{ label: copy.openProfile, onOpen: openAuthor }}
      />
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <View
          style={{
            alignSelf: "flex-start",
            maxWidth: "100%",
            borderRadius: radius.lg,
            paddingTop: 6,
            paddingHorizontal: space[3],
            paddingBottom: space[2],
            backgroundColor: colors.surfaceHover,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "baseline", minWidth: 0 }}>
            <Pressable accessibilityRole="link" onPress={openAuthor} style={{ flexShrink: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={[type.caption, { fontWeight: "700", color: colors.textPrimary }]}>
                {item.authorName}
              </Text>
            </Pressable>
            <Text numberOfLines={1} style={[type.caption, { flexShrink: 0, color: colors.textSecondary }]}>
              {meta.map((part) => ` · ${part}`).join("")}
            </Text>
          </View>
          {item.authorShadowed ? (
            <Text style={[type.label, { alignSelf: "flex-start", color: colors.textSecondary }]}>
              {SUPPORT_COPY[language].accountShadowed}
            </Text>
          ) : null}
          <PostText
            text={item.body}
            mentions={item.mentions}
            onOpenProfile={onOpenProfile}
            onOpenTopic={onOpenTopic}
            style={[type.body, { color: colors.textPrimary }]}
          />
        </View>
        <View style={{ marginHorizontal: ACTIONS_OUTSET, flexDirection: "row", alignItems: "center", gap: space[3] }}>
          <LikeButton
            liked={!!item.liked}
            own={own}
            label={copy.thank}
            size="compact"
            count={item.likesCount}
            language={language}
            onToggle={onLike}
          />
          <ReplyButton label={copy.reply} size="compact" onPress={onReply} />
          <View style={{ marginLeft: "auto" }}>
            <PostMoreButton size="compact" label={copy.more} items={moreItems} />
          </View>
        </View>
      </View>
    </View>
  );
}
