import { useQuery } from "@tanstack/react-query";

import type { Reply, SpotWithMetrics } from "../../app/types";
import { sampleReplies } from "./demoData";
import { isLocalOnlySpot } from "./storage";
import type { BespottedApi } from "../../lib/api/client";
import { queryKeys } from "../../lib/query/queryKeys";

// The backend takes at most this many spots per request.
const BATCH_SIZE = 50;

type Waiter = { resolve: (reply: Reply | null) => void; reject: (error: unknown) => void };
type Batch = { api: BespottedApi; guest: boolean; waiting: Map<string, Waiter[]> };

let open: Batch | null = null;

function send(batch: Batch) {
  const ids = [...batch.waiting.keys()];
  for (let start = 0; start < ids.length; start += BATCH_SIZE) {
    const chunk = ids.slice(start, start + BATCH_SIZE);
    batch.api.spots.topReplies(chunk, { guest: batch.guest }).then(
      (replies) => {
        const bySpot = new Map(replies.map((reply) => [reply.spotId, reply]));
        for (const id of chunk) batch.waiting.get(id)?.forEach((w) => w.resolve(bySpot.get(id) ?? null));
      },
      (error: unknown) => {
        for (const id of chunk) batch.waiting.get(id)?.forEach((w) => w.reject(error));
      },
    );
  }
}

// Post rows mount together, so their lookups wait one tick and go out together.
function loadTopReply(api: BespottedApi, guest: boolean, spotId: string) {
  if (!open || open.api !== api || open.guest !== guest) {
    const batch: Batch = { api, guest, waiting: new Map() };
    open = batch;
    setTimeout(() => {
      if (open === batch) open = null;
      send(batch);
    }, 0);
  }
  const waiting = open.waiting;
  return new Promise<Reply | null>((resolve, reject) => {
    waiting.set(spotId, [...(waiting.get(spotId) ?? []), { resolve, reject }]);
  });
}

type TopReplySource = {
  api: BespottedApi;
  currentUserId: string;
  demo: boolean;
  readOnlyGuest: boolean;
};

// Demo posts live in the bundle, so their top reply comes from the demo replies.
function demoTopReply(spotId: string) {
  const roots = sampleReplies.filter((reply) => reply.spotId === spotId && !reply.parentReplyId);
  return roots.reduce<Reply | null>(
    (top, reply) => (!top || (reply.likesCount ?? 0) > (top.likesCount ?? 0) ? reply : top),
    null,
  );
}

export function useTopReply(source: TopReplySource, spot: SpotWithMetrics) {
  const count = spot.repliesCount ?? 0;
  const local = source.demo || isLocalOnlySpot(spot);
  const enabled = count > 0 && !local;
  const viewer = source.readOnlyGuest ? "guest" : source.currentUserId;
  const query = useQuery({
    queryKey: queryKeys.topReply(viewer, spot.id, count),
    queryFn: () => loadTopReply(source.api, source.readOnlyGuest, spot.id),
    enabled,
  });
  if (local) return { reply: demoTopReply(spot.id), pending: false };
  // Pending: the row keeps the preview's place until the answer comes.
  return enabled ? { reply: query.data ?? null, pending: query.isPending } : { reply: null, pending: false };
}
