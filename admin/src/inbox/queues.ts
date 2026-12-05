import { itemId } from "@shared/features/moderation/inboxModel";
import type {
  ModerationInboxItem,
  ModerationInboxTab,
  ModerationReport,
} from "@shared/features/moderation/types";
import { INBOX_PATHS } from "@shared/lib/api/adminApi";

// The backend's maximum page size; every shared queue path asks for it.
export const PAGE_LIMIT = 100;

// Only the reports queue takes a cursor. The others return their first 100.
export type ReportCursor = { priority: number; createdAt: string; id: string };

export type QueuePage = { items: ModerationInboxItem[]; next: ReportCursor | null };

type ReportRow = ModerationReport & { priority?: number };

export function queuePath(tab: ModerationInboxTab, cursor: ReportCursor | null = null) {
  const base = INBOX_PATHS[tab];
  if (tab !== "reports" || !cursor) return base;
  const params = new URLSearchParams({
    cursorPriority: String(cursor.priority),
    cursorAfter: cursor.createdAt,
    cursorId: cursor.id,
  });
  return `${base}${base.includes("?") ? "&" : "?"}${params}`;
}

export function nextCursor(tab: ModerationInboxTab, items: ModerationInboxItem[]): ReportCursor | null {
  if (tab !== "reports" || items.length < PAGE_LIMIT) return null;
  const last = items[items.length - 1] as ReportRow;
  if (typeof last.priority !== "number") return null;
  return { priority: last.priority, createdAt: last.createdAt, id: last.id };
}

export const toPage = (tab: ModerationInboxTab, result: unknown): QueuePage => {
  const items = Array.isArray(result) ? (result as ModerationInboxItem[]) : [];
  return { items, next: nextCursor(tab, items) };
};

// A row can come back on the next page if it changed between the two reads.
export function mergePages(pages: readonly QueuePage[]): ModerationInboxItem[] {
  const seen = new Set<string>();
  const items: ModerationInboxItem[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      const id = itemId(item);
      if (seen.has(id)) continue;
      seen.add(id);
      items.push(item);
    }
  }
  return items;
}

export const queueCapped = (tab: ModerationInboxTab, pages: readonly QueuePage[]) =>
  tab !== "reports" && pages.some((page) => page.items.length >= PAGE_LIMIT);

export type QueueCount = { total: number; fresh: number; more: boolean };

export const queueCount = (items: ModerationInboxItem[], more: boolean): QueueCount => ({
  total: items.length,
  fresh: items.filter((item) => "status" in item && item.status === "pending").length,
  more,
});

export const countLabel = ({ total, fresh, more }: QueueCount, freshWord: string) => {
  const all = `${total}${more ? "+" : ""}`;
  return fresh > 0 ? `${fresh} ${freshWord} / ${all}` : all;
};
