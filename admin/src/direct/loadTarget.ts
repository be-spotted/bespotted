import type { Reply, Spot } from "@shared/app/types";
import type { HiddenModerationItem } from "@shared/features/moderation/types";
import { ApiRequestError } from "@shared/lib/api/ApiRequestError";
import type { AdminReply, AdminSpot } from "@shared/lib/api/types";

import type { AdminClient } from "../auth/useAdminClient";
import type { ParsedTarget } from "./targetInput";

// The backend's cap on reply threads per page.
const REPLY_PAGE_LIMIT = 50;

type VisibleReplies = { replies: Reply[]; repliesCapped: boolean };

export type LoadedTarget =
  | ({ source: "admin-spot"; spot: AdminSpot } & VisibleReplies)
  | { source: "admin-reply"; reply: AdminReply }
  | { source: "gone" }
  | ({ source: "visible"; spot: Spot } & VisibleReplies)
  | { source: "hidden"; item: HiddenModerationItem }
  | { source: "none" };

export type TargetClient = Pick<AdminClient, "admin" | "spots">;

const hasStatus = (error: unknown, ...statuses: number[]): error is ApiRequestError =>
  error instanceof ApiRequestError && statuses.includes(error.status);

// The admin read answers a missing post with the `not_found` code. A backend
// from before it has no such route and answers a bare 404.
const adminReadMissing = (error: unknown) => hasStatus(error, 404) && error.code !== "not_found";

const isHidden = (item: unknown): item is HiddenModerationItem =>
  typeof item === "object" && item !== null && "hiddenAt" in item && "targetId" in item;

async function visibleReplies(client: TargetClient, spotId: string): Promise<VisibleReplies> {
  const replies = await client.spots.replies(spotId, { cursor: null, limit: REPLY_PAGE_LIMIT });
  const roots = replies.filter((reply) => !reply.parentReplyId).length;
  return { replies, repliesCapped: roots >= REPLY_PAGE_LIMIT };
}

// Null when the backend has no admin read yet.
async function loadByAdminRead(client: TargetClient, target: ParsedTarget): Promise<LoadedTarget | null> {
  try {
    if (target.targetType === "reply") {
      return { source: "admin-reply", reply: await client.admin.reply(target.targetId) };
    }
    const spot = await client.admin.spot(target.targetId);
    // Replies come from the user read, which shows what users see: none for a
    // hidden post or one the operator cannot see as a user.
    const replies = await visibleReplies(client, spot.id).catch((error: unknown) => {
      if (hasStatus(error, 403, 404)) return { replies: [], repliesCapped: false };
      throw error;
    });
    return { source: "admin-spot", spot, ...replies };
  } catch (error) {
    if (adminReadMissing(error)) return null;
    if (hasStatus(error, 404)) return { source: "gone" };
    throw error;
  }
}

// The old path: a visible spot from the user read, anything hidden from the
// first 100 rows of the hidden queue.
async function loadByUserRead(client: TargetClient, target: ParsedTarget): Promise<LoadedTarget> {
  if (target.targetType === "spot") {
    try {
      const spot = await client.spots.get(target.targetId);
      return { source: "visible", spot, ...(await visibleReplies(client, spot.id)) };
    } catch (error) {
      if (!hasStatus(error, 404)) throw error;
    }
  }
  const hidden = await client.admin.inbox("hidden");
  const item = hidden.filter(isHidden).find(
    (row) => row.targetType === target.targetType && row.targetId === target.targetId,
  );
  return item ? { source: "hidden", item } : { source: "none" };
}

export async function loadTarget(client: TargetClient, target: ParsedTarget): Promise<LoadedTarget> {
  return (await loadByAdminRead(client, target)) ?? loadByUserRead(client, target);
}
