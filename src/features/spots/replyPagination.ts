import type { Reply } from "../../app/types";

export const REPLY_ROOT_PAGE_SIZE = 40;

export type ReplyCursor = {
  createdAt: string;
  id: string;
};

export type ReplyPaginationState = {
  cursor: ReplyCursor | null;
  hasMore: boolean;
};

export function createReplyPaginationState(
  hasMore = true,
): ReplyPaginationState {
  return { cursor: null, hasMore };
}

export function rootReplyCount(items: Reply[]) {
  return new Set(
    items.filter((reply) => !reply.parentReplyId).map((reply) => reply.id),
  ).size;
}

export function hasMoreReplyRoots(
  items: Reply[],
  limit = REPLY_ROOT_PAGE_SIZE,
) {
  return rootReplyCount(items) === limit;
}

export function cursorForReplyPage(items: Reply[]): ReplyCursor | null {
  const lastRoot = items.filter((reply) => !reply.parentReplyId).at(-1);
  if (
    !lastRoot?.id ||
    !lastRoot.createdAt ||
    !Number.isFinite(new Date(lastRoot.createdAt).getTime())
  ) {
    return null;
  }
  return { createdAt: lastRoot.createdAt, id: lastRoot.id };
}

export function mergeReplyPages(current: Reply[], nextPage: Reply[]) {
  const byId = new Map(current.map((reply) => [reply.id, reply]));
  for (const reply of nextPage) byId.set(reply.id, reply);
  return Array.from(byId.values());
}
