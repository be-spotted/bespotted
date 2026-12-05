import type { Reply, ReplyThreadItem } from "../../../app/types";
import { mergeReplies } from "../../spots/storage";

export function threadReplies(replies: Reply[]): ReplyThreadItem[] {
  const normalized = mergeReplies(replies);
  const ids = new Set(normalized.map((reply) => reply.id));
  const roots: Reply[] = [];
  const childrenByParent = new Map<string, Reply[]>();
  for (const reply of normalized) {
    const parentId = reply.parentReplyId || null;
    if (parentId && ids.has(parentId)) {
      childrenByParent.set(parentId, [...(childrenByParent.get(parentId) ?? []), reply]);
    } else {
      roots.push(reply);
    }
  }
  return roots.flatMap((root) => [
    { ...root, depth: 0 },
    ...(childrenByParent.get(root.id) ?? []).map((child) => ({ ...child, depth: 1 })),
  ]);
}
