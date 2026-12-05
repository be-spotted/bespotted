import { useEffect, useRef } from "react";

import { userErrorMessage } from "@shared/lib/api/ApiRequestError";

import type { AdminClient } from "../../auth/useAdminClient";
import { COPY } from "../../copy";
import { Button } from "../../ui/Button";
import { SegmentedControl } from "../../ui/SegmentedControl";
import { EmptyState, ErrorState, LoadingList, Notice } from "../../ui/States";
import type { DirectActions } from "../useDirectActions";
import { filterSpots, type BrowseFilters } from "./browseModel";
import { SpotCard } from "./SpotCard";
import { useWhenNear } from "../../ui/useNearViewport";
import { useSpotBrowse } from "./useSpotBrowse";

type Props = {
  actions: DirectActions;
  canBanAccounts: boolean;
  client: AdminClient;
  filter: string;
  filters: BrowseFilters;
  userId: string;
  onFilters: (filters: BrowseFilters) => void;
};

const SORTS = [
  { value: "recent" as const, label: COPY.browseRecent },
  { value: "active" as const, label: COPY.browseActive },
];

const STATES = [
  { value: "all" as const, label: COPY.browseStateAll },
  { value: "visible" as const, label: COPY.browseStateVisible },
  { value: "hidden" as const, label: COPY.browseStateHidden },
];

export function SpotBrowser({ actions, canBanAccounts, client, filter, filters, userId, onFilters }: Props) {
  const browse = useSpotBrowse(client, userId, filters);
  const fallback = browse.source === "fallback";
  const shown = filterSpots(browse.items, filter);
  const saved = actions.result?.ok ? actions.result : null;
  const end = useRef<HTMLDivElement>(null);
  // Typing in the box filters loaded posts only; paging on would load them all.
  useWhenNear(end, browse.loadMore, browse.hasMore && !browse.fetching && !browse.error && !filter.trim());
  const reload = useRef(browse.reload);
  reload.current = browse.reload;
  // A hide, restore or ban changes what the list shows.
  useEffect(() => {
    if (saved) reload.current();
  }, [saved]);

  return (
    <section className="stack" aria-labelledby="browse-title">
      <div className="section-head">
        <h2 id="browse-title">{COPY.browseTitle}</h2>
        <span className="spacer" />
        <SegmentedControl
          label={COPY.browseState}
          options={STATES}
          value={filters.state}
          disabled={fallback}
          onChange={(state) => onFilters({ ...filters, state })}
        />
        <SegmentedControl label={COPY.browseSort} options={SORTS} value={filters.sort} onChange={(sort) => onFilters({ ...filters, sort })} />
        <Button small busy={browse.fetching && !browse.loadingMore} onClick={browse.reload}>{COPY.refresh}</Button>
      </div>
      {fallback ? <Notice>{COPY.browseFallback}</Notice> : null}
      {filter.trim() ? <Notice>{COPY.browseFilterNote}</Notice> : null}
      {browse.loading ? (
        <LoadingList rows={4} height={180} />
      ) : browse.error ? (
        <ErrorState
          title={COPY.browseFailed}
          message={userErrorMessage(browse.error, COPY.browseFailed)}
          retrying={browse.fetching}
          onRetry={browse.reload}
        />
      ) : shown.length === 0 ? (
        <EmptyState title={filter.trim() ? COPY.browseNoMatch : COPY.browseEmpty} />
      ) : (
        <div className="spot-grid">
          {shown.map((spot) => (
            <SpotCard key={spot.id} spot={spot} actions={actions} canBanAccounts={canBanAccounts} />
          ))}
        </div>
      )}
      {browse.hasMore && !browse.error ? (
        <div className="load-more" ref={end}>
          <Button busy={browse.loadingMore} onClick={browse.loadMore}>{COPY.loadMore}</Button>
        </div>
      ) : null}
    </section>
  );
}
