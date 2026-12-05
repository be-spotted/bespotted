import { infiniteQueryOptions } from "@tanstack/react-query";

import type { ModerationInboxTab } from "@shared/features/moderation/types";
import type { ApiRequest } from "@shared/lib/api/request";
import { readJson } from "@shared/lib/api/request";

import { queuePath, toPage, type ReportCursor } from "./queues";

export const queueKey = (userId: string) => ["queue", userId] as const;

export const queueQuery = (request: ApiRequest, userId: string, tab: ModerationInboxTab) =>
  infiniteQueryOptions({
    queryKey: [...queueKey(userId), tab],
    initialPageParam: null as ReportCursor | null,
    queryFn: async ({ pageParam }) => toPage(tab, await readJson<unknown>(await request(queuePath(tab, pageParam)))),
    getNextPageParam: (last) => last.next,
  });
