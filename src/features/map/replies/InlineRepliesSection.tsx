import React from "react";
import { Text, View } from "react-native";

import type { AppLanguage, Reply, ReplyThreadItem, SpotWithMetrics } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { POST_VIEW_COPY } from "../../../i18n/postViewCopy";
import { Button } from "../../../ui/controls/Button";
import { EmptyState } from "../../../ui/lists/EmptyState";
import { RowSkeleton } from "../../../ui/lists/Skeleton";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space, type } from "../../../ui/tokens/webTokens";
import type { ReplyPaginationState } from "../../spots/replyPagination";
import { MAP_COPY } from "../mapCopy";
import type { ReplyCopy } from "./replyCopy";
import { ReplyRow } from "./ReplyRow";
import { isByPostAuthor, isOwnReply, threadPlace } from "./replyRowRules";

export type InlineRepliesContext = {
  askReplyReport: (reply: Reply) => void;
  cancelReplyEdit: () => void;
  canInteract: (reason: string) => boolean;
  confirmDeleteReply: (reply: Reply) => void;
  currentUserId: string;
  editingReply: Reply | null;
  formatFeedTimestamp: (value: string) => string;
  language: AppLanguage;
  loadMoreReplies: () => void;
  openProfile: (userId: string) => void | Promise<void>;
  openReplies: (spot: SpotWithMetrics) => unknown;
  openTopicHub: (topic: string) => void;
  readOnlyGuest: boolean;
  repliesLoadFailed: boolean;
  repliesLoading: boolean;
  repliesLoadingMore: boolean;
  replyCopy: ReplyCopy;
  replyPagination: ReplyPaginationState;
  replyTarget: Reply | null;
  selected: SpotWithMetrics | null;
  setReplyTarget: (reply: Reply | null) => void;
  startReplyEdit: (reply: Reply) => void;
  startReplyTo: (reply: Reply) => void;
  t: (typeof COPY)[AppLanguage];
  threadedReplies: ReplyThreadItem[];
  toggleReplyLike: (reply: Reply) => void | Promise<void>;
};

// webapp/src/features/spots/InlineReplies.tsx: the replies under the open
// post, with no heading. What the field is doing (an answer to someone, an
// edit) sits on top with Cancel; skeleton rows while the first page loads,
// a retry when it failed, one muted line when there are none.
export function InlineRepliesSection({ ctx }: { ctx: InlineRepliesContext }) {
  const { colors } = useUiTheme();
  const { t, threadedReplies, replyTarget, editingReply, language } = ctx;
  const postCopy = POST_VIEW_COPY[language];
  const bar = editingReply
    ? { label: ctx.replyCopy.editing, text: editingReply.body, close: ctx.cancelReplyEdit }
    : replyTarget
      ? { label: t.replyTo, text: `${replyTarget.authorName}: ${replyTarget.body}`, close: () => ctx.setReplyTarget(null) }
      : null;
  const rowCopy = {
    deleteReply: ctx.replyCopy.deleteReply,
    edited: ctx.replyCopy.edited,
    editReply: ctx.replyCopy.editReply,
    more: postCopy.more,
    openProfile: t.openProfile,
    postAuthor: postCopy.postAuthor,
    reply: t.reply,
    reportReply: t.reportReply,
    thank: t.thank,
  };
  const retry = () => {
    if (ctx.selected) void ctx.openReplies(ctx.selected);
  };
  const openProfile = (userId: string) => void ctx.openProfile(userId);

  return (
    <View accessibilityLabel={t.replies} style={{ paddingBottom: space[2] }}>
      {bar ? (
        <View
          style={{
            minHeight: 58,
            marginTop: 10,
            marginHorizontal: space[3],
            paddingLeft: 14,
            paddingRight: space[1],
            flexDirection: "row",
            alignItems: "center",
            borderRadius: radius.sm,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceHover,
          }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.caption, { color: colors.textSecondary }]}>{bar.label}</Text>
            <Text numberOfLines={1} style={[type.body, { fontWeight: "600", color: colors.textPrimary }]}>
              {bar.text}
            </Text>
          </View>
          <Button size="compact" label={t.cancel} onPress={bar.close} />
        </View>
      ) : null}
      {ctx.repliesLoading && threadedReplies.length === 0 ? (
        <RowSkeleton label={t.repliesLoading} shape="reply" rows={3} late />
      ) : threadedReplies.length === 0 && ctx.repliesLoadFailed ? (
        <EmptyState title={t.repliesLoadFailed} error action={{ label: MAP_COPY[language].feedRetry, onPress: retry }} />
      ) : threadedReplies.length === 0 ? (
        <EmptyState title={postCopy.noReplies} />
      ) : (
        threadedReplies.map((item, index) => (
          <ReplyRow
            key={item.id}
            item={item}
            place={threadPlace(item, threadedReplies[index + 1])}
            own={isOwnReply(item, ctx.currentUserId, ctx.readOnlyGuest)}
            byPostAuthor={isByPostAuthor(ctx.selected, item)}
            time={ctx.formatFeedTimestamp(item.createdAt)}
            copy={rowCopy}
            language={language}
            onOpenProfile={openProfile}
            onOpenTopic={ctx.openTopicHub}
            onLike={() => void ctx.toggleReplyLike(item)}
            onReply={() => {
              if (ctx.canInteract("reply")) ctx.startReplyTo(item);
            }}
            onEdit={() => ctx.startReplyEdit(item)}
            onDelete={() => ctx.confirmDeleteReply(item)}
            onReport={() => ctx.askReplyReport(item)}
          />
        ))
      )}
      {!ctx.repliesLoading && ctx.replyPagination.hasMore && threadedReplies.length > 0 ? (
        <View style={{ alignItems: "center", paddingVertical: space[1] }}>
          <Button
            label={t.loadMore}
            loading={ctx.repliesLoadingMore}
            disabled={ctx.repliesLoadingMore}
            onPress={ctx.loadMoreReplies}
          />
        </View>
      ) : null}
    </View>
  );
}
