import type { Reply } from "../../app/types";
import type { BespottedApi } from "../../lib/api/client";
import { REPLY_ROOT_PAGE_SIZE } from "./replyPagination";

// A first page asked for on a press that opens the post is used when the post
// opens soon after; an older one is asked for again.
export const REPLY_PREFETCH_TTL_MS = 30_000;
// A request still out after this is not waited for: the open asks again.
export const REPLY_PREFETCH_PENDING_MS = 5_000;
const KEPT = 12;

type Entry = { api: BespottedApi; at: number; guest: boolean; page: Promise<Reply[]>; settled: boolean };
const entries = new Map<string, Entry>();

const firstPage = (api: BespottedApi, spotId: string, guest: boolean) =>
  api.spots.replies(spotId, { cursor: null, limit: REPLY_ROOT_PAGE_SIZE }, { guest });

const fresh = (entry: Entry | undefined, api: BespottedApi, guest: boolean, now: number): entry is Entry =>
  !!entry &&
  entry.api === api &&
  entry.guest === guest &&
  now - entry.at < (entry.settled ? REPLY_PREFETCH_TTL_MS : REPLY_PREFETCH_PENDING_MS);

export function prefetchReplies(api: BespottedApi, spotId: string, guest: boolean, now = Date.now()) {
  if (fresh(entries.get(spotId), api, guest, now)) return;
  const page = firstPage(api, spotId, guest);
  const entry: Entry = { api, at: now, guest, page, settled: false };
  page.then(
    () => {
      entry.settled = true;
    },
    () => {
      if (entries.get(spotId) === entry) entries.delete(spotId);
    },
  );
  entries.delete(spotId);
  entries.set(spotId, entry);
  if (entries.size > KEPT) entries.delete(entries.keys().next().value as string);
}

// Another account's pages are never kept for the next one.
export function clearReplyPrefetch() {
  entries.clear();
}

// The first page of the open post: the prefetched one when it is fresh, once.
export function firstReplyPage(api: BespottedApi, spotId: string, guest: boolean, now = Date.now()) {
  const entry = entries.get(spotId);
  entries.delete(spotId);
  return fresh(entry, api, guest, now) ? entry.page : firstPage(api, spotId, guest);
}
