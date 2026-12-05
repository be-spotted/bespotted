import type { QueryClient } from "@tanstack/react-query";

import { inboxTabs } from "@shared/features/moderation/inboxModel";

import type { AdminClient } from "../auth/useAdminClient";
import { browseQuery } from "../direct/browse/browseQuery";
import { hubQuery } from "../hub/hubQuery";
import { DEFAULT_BROWSE_FILTERS } from "../direct/browse/browseModel";
import { queueQuery } from "../inbox/queueQuery";
import { placeHubsQuery } from "../places/placeHubsQuery";
import { DEFAULT_RANGE } from "../stats/statsModel";
import { audienceQuery, contentQuery, operatorStatsQuery } from "../stats/statsQueries";
import type { PanelPage } from "./pages";

const STATUS_KEY = "admin-status";

export const statusKey = (userId: string) => [STATUS_KEY, userId] as const;

// Starts the first screen's requests next to the status check instead of
// after it. The server refuses them to a non-admin, and nothing is drawn
// before the check passes. Resolves when the first screen's data is in.
export function prefetchPageData(page: PanelPage, client: AdminClient, userId: string, queryClient: QueryClient): Promise<unknown> {
  switch (page) {
    case "inbox":
      // The restricted queue depends on the status answer; it loads after.
      return Promise.all(
        inboxTabs(false).map((tab) => queryClient.prefetchInfiniteQuery(queueQuery(client.request, userId, tab))),
      );
    case "stats":
      void queryClient.prefetchQuery(audienceQuery(client.admin, userId, DEFAULT_RANGE));
      void queryClient.prefetchQuery(contentQuery(client.admin, userId, DEFAULT_RANGE));
      return queryClient.prefetchQuery(operatorStatsQuery(client.admin, userId, DEFAULT_RANGE));
    case "actions":
      return queryClient.prefetchInfiniteQuery(browseQuery(client, userId, DEFAULT_BROWSE_FILTERS));
    case "places":
      return queryClient.prefetchQuery(placeHubsQuery(client.request, userId));
    case "lab":
      return Promise.resolve();
    case "hub":
      return queryClient.prefetchQuery(hubQuery(client.admin, userId));
  }
}

// An account that is not an operator keeps nothing but its status answer.
export function discardPageData(queryClient: QueryClient) {
  const notStatus = { predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[0] !== STATUS_KEY };
  void queryClient.cancelQueries(notStatus);
  queryClient.removeQueries(notStatus);
}
