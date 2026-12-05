import type { Dispatch, RefObject, SetStateAction } from "react";

import type { AppLanguage, Spot } from "../../../app/types";
import { ApiRequestError } from "../../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../../lib/api/client";
import { NEARBY_HUB_ID, SPOT_PAGE_SIZE } from "../../../lib/configConstants";
import { withoutLapsedMedia } from "../../../lib/mediaUrl";
import { feedPageCursor, limitFeedSpots, setBoundedFeedCache, type FeedPageCursor } from "../../spots/spotList";
import { normalizeSpotList, type CachedFeedList } from "../../spots/storage";
import { MAP_COPY } from "../mapCopy";
import { pendingSpotDeletesFor, readDemoFeed } from "./feedLoadStorage";
import { DEFAULT_FEED_RADIUS_KM, isInFeedArea, type FeedArea } from "./feedArea";
import { keptListFor, reusableAreaList, type AreaList } from "./feedAreaReuse";
import { feedListParams, feedQuery } from "./feedQueryKey";
import { coverageOf, type MapCoverage } from "./mapSpotStore";
import { loadMapExtras, requestMapPoints } from "./mapPoints";

const PAGE_RETRY_MS = 3000;

export type FeedListOptions = { cache?: boolean; coverage?: MapCoverage };

export type FeedApi = { spots: Pick<BespottedApi["spots"], "list" | "points" | "remove"> };

// The map's own posts beside the feed list (mapSpotStore.ts).
export type FeedMapSpots = {
  keepMapSpotsFor: (base: string) => void;
  ingestMapSpots: (spots: Spot[], coverage: MapCoverage) => void;
  ingestMapPoints: (points: Spot[], coverage: MapCoverage) => void;
};

export type MapLoad = { key: string; ready: boolean };

// What the list on screen is the list of. Likes, replies and the expiry
// timer save the whole list on the device, so they save it under this, never
// under the list being asked for: a topic or following list is not kept, and
// an area's list is kept with its area.
export type KeptListTag = { keep: boolean; area: FeedArea | null };
export const NOT_KEPT: KeptListTag = { keep: false, area: null };

// `quiet`: a live reload. It leaves the feed state alone until it succeeds,
// says nothing on failure, and gives way to a load the user started. It
// answers true once its list is on screen, false when it gave way.
export type LoadSpots = (append?: boolean, showLoading?: boolean, quiet?: boolean) => Promise<boolean | void>;

// The values of the render a load was made in.
export type FeedLoadInput = {
  activeFeedArea: FeedArea | null;
  activeHubId: string;
  api: FeedApi;
  applySpotList: (items: Spot[], options?: FeedListOptions) => Spot[];
  currentUserId: string | null;
  demo: boolean;
  feedFollowingOnly: boolean;
  getVisibleArea: () => FeedArea | null;
  hideOfficialPosts: boolean;
  keptListRef: RefObject<KeptListTag>;
  language: AppLanguage;
  mapSpots: FeedMapSpots;
  paginationCursorRef: RefObject<string | null>;
  position: [number, number] | null;
  readOnlyGuest: boolean;
  readSpotCache: () => Promise<CachedFeedList>;
  setFeedArea: Dispatch<SetStateAction<FeedArea | null>>;
  setHasMoreSpots: (value: boolean) => void;
  setLoading: (value: boolean) => void;
  setLoadingMore: (value: boolean) => void;
  setSnack: (message: string) => void;
  spotsRef: RefObject<Spot[]>;
};

export type FeedLoadView = {
  setFeedLoadFailed: (failed: boolean) => void;
  // The list on screen is an older one: the last load of it failed.
  setFeedStale: (stale: boolean) => void;
  // The last failure never reached the server (no connection).
  setFeedOffline: (offline: boolean) => void;
  // A load runs while a list stays on screen: a hint, never a blocking state.
  setFeedRefreshing: (refreshing: boolean) => void;
  setFeedListArea: (area: FeedArea | null) => void;
  // The query whose own list is on screen, or whose load failed.
  setFeedListKey: (key: string) => void;
  setMapLoad: (load: MapLoad) => void;
};

// The loads of one feed. What they share across renders lives here; each load
// reads the values of the render it was made in.
export function createFeedLoads() {
  const queryCache = new Map<string, Spot[]>();
  let request = 0;
  // The query whose list is on screen, so a failed switch cannot page the old list.
  let displayedKey: string | null = null;
  let paginating = false;
  // After a failed page the next one waits a moment, so a list held at its
  // end does not ask again on every scroll event.
  let pageRetryAt = 0;
  let loadInFlight = false;
  let pageCursor: FeedPageCursor | null = null;
  let shownArea: AreaList | null = null;
  return (input: FeedLoadInput, view: FeedLoadView): LoadSpots => {
    const { activeFeedArea, activeHubId, api, applySpotList, currentUserId, demo, feedFollowingOnly, hideOfficialPosts, paginationCursorRef, readOnlyGuest, setHasMoreSpots, setLoading, setLoadingMore, spotsRef } = input;
    const { setFeedListArea, setFeedListKey, setFeedLoadFailed, setFeedOffline, setFeedRefreshing, setFeedStale, setMapLoad } = view;
    return async (append = false, showLoading = false, quiet = false) => {
      if (append && paginating) return;
      if (append && Date.now() < pageRetryAt) return;
      if (quiet && (loadInFlight || paginating)) return false;
      // Without a cursor the first page is still loading or failed, and paging
      // would fetch it again.
      if (append && !paginationCursorRef.current) return;
      if (append) paginating = true;
      const query = feedQuery({ activeHubId, area: activeFeedArea, currentUserId, feedFollowingOnly, hideOfficialPosts, position: input.position, readOnlyGuest });
      const { anchor, base: feedBase, key: queryKey } = query;
      if (!append) input.mapSpots.keepMapSpotsFor(feedBase);
      let mapExtrasPending = false;
      if (!append) setMapLoad({ key: queryKey, ready: false });
      const requestId = append ? request : ++request;
      const keepable = !feedFollowingOnly && activeHubId === NEARBY_HUB_ID;
      const shownAs: KeptListTag = { keep: keepable, area: activeFeedArea };
      // Set before a list of this load is applied, which may save it at once.
      const showThisList = () => {
        input.keptListRef.current = shownAs;
      };
      const reused =
        !append && !quiet && !showLoading && !demo && activeFeedArea
          ? reusableAreaList(shownArea, spotsRef.current, feedBase, activeFeedArea)
          : null;
      if (reused && activeFeedArea) {
        showThisList();
        applySpotList(reused, { coverage: { area: activeFeedArea, reach: null } });
        shownArea = { base: feedBase, area: activeFeedArea, complete: true };
        displayedKey = queryKey;
        setFeedListKey(queryKey);
        setFeedListArea(activeFeedArea);
        setHasMoreSpots(false);
        setFeedLoadFailed(false);
        setFeedStale(false);
        setLoading(false);
        setFeedRefreshing(false);
        loadInFlight = false;
        paginationCursorRef.current = null;
        return true;
      }
      const hasMemoryCache = !append && queryCache.has(queryKey);
      const memoryCachedSpots = append ? [] : (queryCache.get(queryKey) ?? []);
      let cachedSpots: Spot[] = [];
      let pendingDeletes = new Set<string>();
      const canUseSpotCache = !append && keepable;
      // A map area reads the kept list only while nothing shows yet (the
      // start), never on a pan: the list on screen stays until the new one.
      const readsKeptList = canUseSpotCache && !hasMemoryCache && (!activeFeedArea || (!displayedKey && !spotsRef.current.length));
      if (append) setLoadingMore(true);
      else if (!quiet) {
        loadInFlight = true;
        shownArea = null;
        if (hasMemoryCache) {
          showThisList();
          applySpotList(withoutLapsedMedia(memoryCachedSpots));
          displayedKey = queryKey;
          setFeedListKey(queryKey);
          setFeedListArea(activeFeedArea);
        }
        // Only a first load with nothing to show blocks the list; otherwise
        // the list on screen stays until the new one arrives.
        const blocking = showLoading || (!hasMemoryCache && !spotsRef.current.length && !displayedKey);
        setLoading(blocking);
        setFeedRefreshing(!blocking);
        setHasMoreSpots(true);
        setFeedLoadFailed(false);
        paginationCursorRef.current = null;
      }
      try {
        if (demo) {
          const all = await readDemoFeed();
          showThisList();
          applySpotList(activeFeedArea ? all.filter((spot) => isInFeedArea(spot, activeFeedArea)) : all, {
            coverage: { area: activeFeedArea, reach: null },
          });
          setFeedListArea(activeFeedArea);
          setHasMoreSpots(false);
          paginationCursorRef.current = null;
          return;
        }

        if (!readOnlyGuest) pendingDeletes = await pendingSpotDeletesFor(api, currentUserId);
        const visible = (items: Spot[]) => (pendingDeletes.size ? items.filter((spot) => !pendingDeletes.has(spot.id)) : items);

        if (readsKeptList) {
          cachedSpots = withoutLapsedMedia(visible(keptListFor(await input.readSpotCache(), activeFeedArea)));
          if (cachedSpots.length && requestId === request) {
            // Not saved again: filtered to an area it would replace a longer list.
            showThisList();
            applySpotList(cachedSpots);
            displayedKey = queryKey;
            setFeedListKey(queryKey);
            setFeedListArea(activeFeedArea);
            setLoading(false);
            setHasMoreSpots(false);
          }
        }

        const params = feedListParams(query, { activeHubId, area: activeFeedArea, hideOfficialPosts });
        if (append && paginationCursorRef.current && pageCursor) {
          Object.assign(params, pageCursor);
        }
        params.limit = SPOT_PAGE_SIZE;

        const mapPoints = requestMapPoints(
          append ? null : (activeFeedArea ?? input.getVisibleArea()),
          params,
          (box) => api.spots.points(box, { guest: readOnlyGuest }),
        );
        const loaded = await api.spots.list(params, { guest: readOnlyGuest });
        const normalizedLoaded = visible(normalizeSpotList(loaded));
        const nextCursor = normalizedLoaded.at(-1)?.createdAt ?? loaded.at(-1)?.createdAt ?? null;
        const nextPageCursor = feedPageCursor(loaded, anchor);

        if (append) {
          // After a query change spotsRef holds the new list, not this one.
          if (requestId !== request) return;
          const combined = normalizedLoaded.length
            ? limitFeedSpots(normalizeSpotList([...spotsRef.current, ...normalizedLoaded]))
            : spotsRef.current;
          setBoundedFeedCache(queryCache, queryKey, combined);
          if (normalizedLoaded.length) applySpotList(combined, { cache: canUseSpotCache });
          if (shownArea?.area === activeFeedArea) {
            shownArea = { ...shownArea, complete: loaded.length < SPOT_PAGE_SIZE };
          }
        } else {
          // Paging that started meanwhile, or a longer list, is the user's to
          // keep; only the posts it shares with this page are brought up to date.
          if (quiet && (paginating || spotsRef.current.length > SPOT_PAGE_SIZE)) {
            if (requestId !== request || paginating) return false;
            const fresh = new Map(normalizedLoaded.map((spot) => [spot.id, spot]));
            applySpotList(spotsRef.current.map((spot) => fresh.get(spot.id) ?? spot), { cache: canUseSpotCache });
            return true;
          }
          setBoundedFeedCache(queryCache, queryKey, normalizedLoaded);
          if (requestId !== request) return;
          const area = { center: anchor, radiusKm: activeFeedArea?.radiusKm ?? DEFAULT_FEED_RADIUS_KM };
          showThisList();
          applySpotList(normalizedLoaded, { cache: canUseSpotCache, coverage: coverageOf(loaded, area, SPOT_PAGE_SIZE) });
          displayedKey = queryKey;
          setFeedListArea(activeFeedArea);
          shownArea = activeFeedArea
            ? { base: feedBase, area: activeFeedArea, complete: loaded.length < SPOT_PAGE_SIZE }
            : null;
          setFeedLoadFailed(false);
          setFeedStale(false);
          mapExtrasPending = true;
          void loadMapExtras(mapPoints, {
            firstPage: loaded,
            params,
            area,
            view: activeFeedArea ?? input.getVisibleArea(),
            pageSize: SPOT_PAGE_SIZE,
            list: (next) => api.spots.list(next, { guest: readOnlyGuest }),
            isCurrent: () => requestId === request,
          }).then((more) => {
            if (more?.points) input.mapSpots.ingestMapPoints(visible(more.spots), more.coverage);
            else if (more) input.mapSpots.ingestMapSpots(visible(normalizeSpotList(more.spots)), more.coverage);
            if (requestId === request) setMapLoad({ key: queryKey, ready: true });
          });
        }
        setHasMoreSpots(loaded.length >= SPOT_PAGE_SIZE);
        paginationCursorRef.current = nextCursor;
        pageCursor = nextPageCursor;
        return true;
      } catch (error) {
        if (requestId !== request || quiet) return;
        setFeedOffline(error instanceof ApiRequestError && error.code === "network_error");
        const copy = MAP_COPY[input.language];
        if (append) {
          pageRetryAt = Date.now() + PAGE_RETRY_MS;
          input.setSnack(copy.feedMoreFailed);
        } else if (activeFeedArea && displayedKey !== queryKey) {
          // Another place's list would pass as this area, so go back to
          // nearby. A list of this area on screen (kept, from memory or an
          // earlier load, also on a retry) stays, marked as older.
          setHasMoreSpots(false);
          input.setSnack(copy.feedLoadFailed);
          input.setFeedArea(null);
          setFeedStale(true);
        } else if (!cachedSpots.length && !spotsRef.current.length) {
          setHasMoreSpots(false);
          // Nothing to show is not saved: it would delete a kept list of
          // another place that a later start can still show.
          showThisList();
          applySpotList([]);
          paginationCursorRef.current = null;
          setFeedLoadFailed(true);
          setFeedStale(false);
        } else {
          if (displayedKey !== queryKey) setHasMoreSpots(false);
          input.setSnack(copy.feedLoadFailed);
          setFeedStale(true);
        }
      } finally {
        if (append) paginating = false;
        if (append) setLoadingMore(false);
        else if (requestId === request) {
          setFeedListKey(queryKey);
          setLoading(false);
          setFeedRefreshing(false);
          loadInFlight = false;
        }
        if (!append && !mapExtrasPending && requestId === request) setMapLoad({ key: queryKey, ready: true });
      }
    };
  };
}
