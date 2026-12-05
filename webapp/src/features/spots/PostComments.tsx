import type { Reply, SpotWithMetrics } from "@shared/app/types";

import { ProfileAvatar } from "../../ui/Avatar";
import { mediaUrlFor } from "../../lib/media";
import { ThreadLine } from "../../ui/ThreadLine";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { copyOrOriginal } from "@shared/lib/imageSizes";

// The most thanked reply under a feed post, hanging off the post's avatar by
// a thread line. The whole preview is one button that opens the replies, so
// the body stays plain text: no nested links.
export function PostComments({
  ctx,
  spot,
  reply,
  onLeave,
}: {
  ctx: MapCtx;
  spot: SpotWithMetrics;
  reply: Reply;
  onLeave?: () => void;
}) {
  return (
    <button
      type="button"
      className="post-comment"
      onClick={() => {
        onLeave?.();
        void ctx.openReplies(spot);
      }}
    >
      <ThreadLine part="bridge" />
      <span className="post-comment-avatar" aria-hidden="true">
        <ProfileAvatar avatarUri={mediaUrlFor(copyOrOriginal(reply.authorAvatar, reply.authorAvatarSmallUrl))} name={reply.authorName} size={28} />
      </span>
      <span className="post-comment-bubble">
        <span className="post-comment-author">{reply.authorName}</span>
        <span className="post-comment-body">{reply.body}</span>
      </span>
    </button>
  );
}

// The preview's place while the reply loads: one line of reply, the most
// common size, so the reply lands without pushing the rows below.
export function PostCommentPlaceholder() {
  return (
    <span className="post-comment post-comment-placeholder" aria-hidden="true">
      <ThreadLine part="bridge" />
      <span className="post-comment-avatar">
        <span className="post-comment-placeholder-avatar" />
      </span>
      <span className="post-comment-bubble" />
    </span>
  );
}
