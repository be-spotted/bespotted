import type { Reply } from "../../../app/types";

export const REPLY_ATTEMPT_COOLDOWN_MS = 2500;
export const REPLY_MAX_LENGTH = 280;

export const replyDraftAfterSend = (current: string, sent: string) =>
  current.trim() === sent ? "" : current;

export const replyParentId = (
  target: Pick<Reply, "id" | "parentReplyId"> | null,
) => (target ? (target.parentReplyId ?? target.id) : null);

export function replyLikeToggle(reply: Pick<Reply, "liked" | "likesCount">) {
  const previousLiked = !!reply.liked;
  const previousCount = Math.max(0, reply.likesCount ?? 0);
  return {
    previousLiked,
    previousCount,
    optimisticLiked: !previousLiked,
    optimisticCount: Math.max(0, previousCount + (previousLiked ? -1 : 1)),
  };
}

export const withReplyLike = <
  T extends { id: string; liked?: boolean; likesCount?: number },
>(
  replies: T[],
  id: string,
  liked: boolean,
  likesCount: number,
) =>
  replies.map((item) =>
    item.id === id ? { ...item, liked, likesCount } : item,
  );

export const withEditedReply = <T extends { id: string }>(replies: T[], edited: T) =>
  replies.map((item) => (item.id === edited.id ? { ...item, ...edited } : item));

export const withRepliesCountDelta = <T extends { repliesCount?: number }>(
  spot: T,
  delta: number,
): T => ({ ...spot, repliesCount: (spot.repliesCount ?? 0) + delta });

// A hidden reply takes its whole thread below it out of the public view.
export const withoutReplySubtree = <T extends { id: string; parentReplyId?: string | null }>(
  replies: T[],
  rootId: string,
): T[] => {
  const removed = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const reply of replies) {
      if (reply.parentReplyId && removed.has(reply.parentReplyId) && !removed.has(reply.id)) {
        removed.add(reply.id);
        grew = true;
      }
    }
  }
  return replies.filter((reply) => !removed.has(reply.id));
};
