import type { ReplyThreadItem } from "@shared/app/types";
import { SUPPORT_COPY } from "@shared/features/moderation/supportCopy";

import { mediaUrlFor } from "../../lib/media";
import { ThreadLine } from "../../ui/ThreadLine";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { AuthorAvatar } from "./AuthorAvatar";
import { LinkedText } from "./LinkedText";
import { ACTION_ICONS } from "./actions/actionIcons";
import { LikeButton } from "./actions/LikeButton";
import { PostMoreButton } from "./actions/PostMoreButton";
import { ReplyButton } from "./actions/ReplyButton";
import type { MenuItem } from "../../ui/Menu";
import { POST_VIEW_COPY } from "@shared/i18n/postViewCopy";
import { copyOrOriginal } from "@shared/lib/imageSizes";

// Where a reply sits in its thread: a reply with answers (parent), an answer
// with later answers below it (child) or the last answer (last). The thread
// is two levels deep: the server keeps every answer under a top reply.
export type ReplyThreadPlace = "single" | "parent" | "child" | "last";

export function ReplyRow({ ctx, item, place }: { ctx: MapCtx; item: ReplyThreadItem; place: ReplyThreadPlace }) {
  const { t } = ctx;
  const own = !ctx.readOnlyGuest && item.authorId === ctx.currentUserId;
  const moderationCopy = SUPPORT_COPY[ctx.language];
  const openAuthor = () => void ctx.openProfile(item.authorId);
  // The post's author answering under their own post is marked, as in X and
  // Facebook. Never on an anonymous post: the mark would name its author.
  const post = ctx.selected;
  const byPostAuthor = !!post && !post.isAnonymous && post.authorId === item.authorId;
  const meta = [
    byPostAuthor ? POST_VIEW_COPY[ctx.language].postAuthor : null,
    ctx.formatFeedTimestamp(item.createdAt),
    item.editedAt ? ctx.replyCopy.edited : null,
  ].filter(Boolean);
  const moreItems: MenuItem[] = own
    ? [
        { key: "edit", label: ctx.replyCopy.editReply, icon: ACTION_ICONS.edit, run: () => ctx.startReplyEdit(item) },
        {
          key: "delete",
          label: ctx.replyCopy.deleteReply,
          icon: ACTION_ICONS.delete,
          tone: "danger",
          run: () => ctx.confirmDeleteReply(item),
        },
      ]
    : [{ key: "report", label: t.reportReply, icon: ACTION_ICONS.report, run: () => ctx.askReplyReport(item) }];
  return (
    <div className={`reply${item.depth > 0 ? " nested" : ""}`}>
      {place === "parent" ? <ThreadLine part="down" /> : null}
      {place === "child" ? <ThreadLine part="through" /> : null}
      {place === "child" || place === "last" ? <ThreadLine part="elbow" /> : null}
      <AuthorAvatar
        author={{ name: item.authorName, avatarUri: mediaUrlFor(copyOrOriginal(item.authorAvatar, item.authorAvatarSmallUrl)) }}
        size={28}
        open={{ label: t.openProfile, onOpen: openAuthor }}
      />
      <div className="reply-content">
        <div className="reply-bubble">
          <div className="reply-meta">
            <button type="button" className="reply-author" onClick={openAuthor}>
              {item.authorName}
            </button>
            <span className="reply-meta-rest">{meta.map((part) => ` · ${part}`).join("")}</span>
          </div>
          {item.authorShadowed ? (
            <span className="moderation-chip md-label-small">{moderationCopy.accountShadowed}</span>
          ) : null}
          <p className="reply-body">
            <LinkedText
              text={item.body}
              mentions={item.mentions}
              onOpenProfile={(userId) => void ctx.openProfile(userId)}
              onOpenTopic={ctx.openTopicHub}
            />
          </p>
        </div>
        <div className="post-actions compact reply-actions">
          <LikeButton
            liked={!!item.liked}
            own={own}
            label={t.thank}
            size="compact"
            count={item.likesCount}
            language={ctx.language}
            onToggle={() => void ctx.toggleReplyLike(item)}
          />
          <ReplyButton
            label={t.reply}
            size="compact"
            onClick={() => {
              if (ctx.canInteract("reply")) ctx.startReplyTo(item);
            }}
          />
          <div className="post-actions-end">
            <PostMoreButton size="compact" label={POST_VIEW_COPY[ctx.language].more} items={moreItems} />
          </div>
        </div>
      </div>
    </div>
  );
}
