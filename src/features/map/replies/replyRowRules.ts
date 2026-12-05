import type { Reply } from "../../../app/types";

// Where a reply sits in its thread: a reply with answers (parent), an answer
// with later answers below it (child) or the last answer (last). The thread
// is two levels deep: the server keeps every answer under a top reply.
export type ReplyThreadPlace = "single" | "parent" | "child" | "last";

export const threadPlace = (item: { depth: number }, next: { depth: number } | undefined): ReplyThreadPlace => {
  const nextIsAnswer = !!next && next.depth > 0;
  if (item.depth === 0) return nextIsAnswer ? "parent" : "single";
  return nextIsAnswer ? "child" : "last";
};

// The post's own author answering is marked, never under an anonymous post:
// the mark would name its author.
export const isByPostAuthor = (
  post: { authorId: string; isAnonymous?: boolean } | null,
  reply: Pick<Reply, "authorId">,
) => !!post && !post.isAnonymous && post.authorId === reply.authorId;

// Edit and delete for the reply's author, report for everyone else, a guest
// included (the report asks them to sign in).
export const isOwnReply = (reply: Pick<Reply, "authorId">, currentUserId: string, readOnlyGuest: boolean) =>
  !readOnlyGuest && !!currentUserId && reply.authorId === currentUserId;

export const replyMetaParts = (parts: { byPostAuthor: string | null; time: string; edited: string | null }) =>
  [parts.byPostAuthor, parts.time, parts.edited].filter((part): part is string => !!part);
