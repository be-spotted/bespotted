import React from "react";
import type { MutableRefObject, RefObject } from "react";
import { FlatList, type ListRenderItem, type NativeScrollEvent, type NativeSyntheticEvent, Platform, View, type ViewToken } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import type { SpotWithMetrics } from "../../../app/types";
import { SHELL_COPY } from "../../../i18n/shellCopy";
import { NEARBY_HUB_ID } from "../../../lib/configConstants";
import { spotMediaFor } from "../../../lib/media";
import { topicFromHubId } from "../../../lib/text";
import { Spinner } from "../../../ui/controls/Spinner";
import { PostSkeleton } from "../../../ui/lists/Skeleton";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space } from "../../../ui/tokens/webTokens";
import { cellKey, type FeedRow } from "../feed/feedRows";
import { createFeedVideoGate, spotIdsAroundViewport } from "../feed/feedVideoGate";
import { useFeedListRows } from "../feed/useFeedListRows";
import type { FeedListScroll } from "../feed/useFeedScrollMemory";
import { FEED_SCROLLED_PX } from "../location/locationLogic";
import { FeedLoadError } from "./FeedLoadError";
import { FeedRowMotion } from "./FeedRowMotion";
import { FeedEmpty, FeedEndNote, type FeedEmptyContext, type FeedEndNoteContext } from "./FeedListStates";
import { FeedSpotItem, type FeedSpotItemContext } from "./FeedSpotItem";
import { feedMore, useFeedHasMore } from "../feed/feedListReadiness";

// The last row and the end note scroll clear of the floating "Mapa" pill, "+",
// the fade under them and the safe area (webapp/src/styles/spots.css,
// .feed-list-footer).
export const FEED_LIST_END_ROOM = 120;

export type FeedListContext = Omit<FeedSpotItemContext, "columnWidth"> &
  FeedEmptyContext &
  FeedEndNoteContext & {
    bottomUiInset: number;
    displayedSpots: SpotWithMetrics[];
    feedLoadFailed: boolean;
    feedScrolledRef: MutableRefObject<boolean>;
    formatFeedTimestamp: (value: string) => string;
    loadSpots: (append?: boolean, showLoading?: boolean) => void | Promise<void>;
    loading: boolean;
    loadingMore: boolean;
    recordSpotImpression?: (spot: SpotWithMetrics) => void;
    refreshFeed: () => void;
  };

export type FeedListRow = FeedRow<SpotWithMetrics>;

const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 0 };

// The row the reader is on stays where it is when rows come or go above it;
// a list at the top shows new rows there (webapp feedScrollAnchor.ts).
const KEEP_READ_ROW = { minIndexForVisible: 0, autoscrollToTopThreshold: 1 };

// expo-video draws into a SurfaceView on Android, which ignores the row's
// opacity: a video row comes and goes at once.
const playsVideo = (spot: SpotWithMetrics) => spotMediaFor(spot)?.kind === "video";

function FeedSeparator() {
  const { colors } = useUiTheme();
  return <View style={{ height: 1, backgroundColor: colors.border }} />;
}

function FeedListFooter({ ctx, bottomUiInset, empty, loadingMore, showEndNote }: { ctx: FeedEndNoteContext; bottomUiInset: number; empty: boolean; loadingMore: boolean; showEndNote: boolean }) {
  const { colors } = useUiTheme();
  return (
    <View style={{ alignItems: "center", borderTopWidth: empty ? 0 : 1, borderTopColor: colors.border, paddingTop: space[4], paddingBottom: FEED_LIST_END_ROOM + bottomUiInset }}>
      {loadingMore ? <Spinner /> : showEndNote ? <FeedEndNote ctx={ctx} /> : null}
    </View>
  );
}

// Only a first load shows the skeleton; a list that refreshes keeps its rows.
function FeedListEmpty({ ctx, failed, loading, onRetry }: { ctx: FeedEmptyContext; failed: boolean; loading: boolean; onRetry: () => void }) {
  if (loading) return <PostSkeleton label={SHELL_COPY[ctx.language].loading} />;
  if (failed) return <FeedLoadError language={ctx.language} onRetry={onRetry} />;
  return <FeedEmpty ctx={ctx} />;
}

// Another list in the feed's rows (a place's posts): its own posts, its own
// empty state, no paging and no end note.
export type OtherRows = { spots: SpotWithMetrics[]; empty: React.ReactElement; loading: boolean; onEnd?: () => void };

type FeedListProps = {
  ctx: FeedListContext;
  listRef?: RefObject<FlatList<FeedListRow> | null>;
  // Which list the rows are (feedListKey).
  listKey?: string;
  // Under the cards: a new list mounts its rows one by one, since a batch of
  // rows holds the UI thread while the map and the cards move, and only the
  // rows of its first screen until it is first shown: each row is about 20
  // native views, made on the UI thread (device trace 2026-12-01: a feed
  // switch made 110 text views).
  covered?: boolean;
  width: number;
  other?: OtherRows;
  scroll?: FeedListScroll;
};

// The phone's list state: the feed's post rows over the whole screen,
// virtualized, the newest props read through a ref so rows stay memoized.
export const FeedList = React.memo(function FeedList({ ctx, listRef, listKey, covered = false, width, other, scroll }: FeedListProps) {
  const { bottomUiInset, feedLoadFailed, formatFeedTimestamp, refreshFeed } = ctx;
  const displayedSpots = other?.spots ?? ctx.displayedSpots;
  const more = useFeedHasMore();
  const hasMoreSpots = other ? false : more;
  const loading = other ? false : ctx.loading;
  const loadingMore = other ? other.loading : ctx.loadingMore;
  const reduced = useReducedMotion();
  const seen = React.useRef<ReadonlySet<string>>(new Set());
  const impressionTimers = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const listActive = React.useRef(!covered && !ctx.fullScreenOpen);
  listActive.current = !covered && !ctx.fullScreenOpen;
  React.useEffect(() => {
    if (!covered && !ctx.fullScreenOpen) return;
    for (const timer of impressionTimers.current.values()) clearTimeout(timer);
    impressionTimers.current.clear();
  }, [covered, ctx.fullScreenOpen]);
  React.useEffect(
    () => () => {
      for (const timer of impressionTimers.current.values()) clearTimeout(timer);
      impressionTimers.current.clear();
    },
    [],
  );
  const fades = React.useCallback((spot: SpotWithMetrics) => seen.current.has(spot.id) && !playsVideo(spot), []);
  const { rows: listRows, scope, enters, drop } = useFeedListRows({ items: displayedSpots, listKey: listKey ?? "", fades, animate: !reduced && !covered });
  const rows = React.useRef(listRows);
  rows.current = listRows;
  const onOtherEnd = React.useRef(other?.onEnd);
  onOtherEnd.current = other?.onEnd;

  // The screen rebuilds ctx and its handlers on every render. Rows and list
  // callbacks read the newest ones through this ref so they can stay stable.
  const latest = React.useRef(ctx);
  React.useLayoutEffect(() => {
    latest.current = ctx;
  });

  const [videoGate] = React.useState(() => createFeedVideoGate(spotIdsAroundViewport(displayedSpots, [0])));
  const { activeHubId, api, currentUserId, demo, featuredTopicRank, formatEventTag, formatExpiresAt, formatFeedDistance, fullScreenOpen, language, readOnlyGuest, t } = ctx;
  React.useLayoutEffect(() => videoGate.setPaused(fullScreenOpen), [fullScreenOpen, videoGate]);
  const columnWidth = width - space[4] * 2 - 40 - space[3];

  // Rows only tell topics apart: switching the feed names draws no row again.
  const rowHubId = topicFromHubId(activeHubId) ? activeHubId : NEARBY_HUB_ID;
  const rowCtx = React.useMemo<FeedSpotItemContext>(
    () => ({
      activeHubId: rowHubId,
      api,
      closeTopicHub: () => latest.current.closeTopicHub(),
      columnWidth,
      currentUserId,
      demo,
      featuredTopicRank,
      formatEventTag,
      formatExpiresAt,
      formatFeedDistance,
      // Videos hear it from the gate.
      fullScreenOpen: false,
      language,
      openProfile: (userId) => latest.current.openProfile(userId),
      openSpotDetail: (spot) => latest.current.openSpotDetail(spot),
      openTopicHub: (topic) => latest.current.openTopicHub(topic),
      readOnlyGuest,
      shareSpot: (spot) => latest.current.shareSpot(spot),
      t,
      toggleLike: (spot) => latest.current.toggleLike(spot),
      toggleSave: (spot) => latest.current.toggleSave(spot),
    }),
    [api, columnWidth, currentUserId, demo, featuredTopicRank, formatEventTag, formatExpiresAt, formatFeedDistance, language, readOnlyGuest, rowHubId, t],
  );

  // Timestamp labels have minute resolution. Changing renderItem at most once a
  // minute keeps them as fresh as they were before rows were memoized.
  const labelMinute = Math.floor(Date.now() / 60_000);
  const renderItem = React.useCallback<ListRenderItem<FeedListRow>>(
    ({ item: { id, item, phase } }) => (
      <FeedRowMotion id={id} phase={phase} enters={enters(id) && !playsVideo(item)} onGone={drop}>
        <FeedSpotItem ctx={rowCtx} item={item} timestampLabel={formatFeedTimestamp(item.createdAt)} videoGate={videoGate} />
      </FeedRowMotion>
    ),
    [drop, enters, formatFeedTimestamp, labelMinute, rowCtx, videoGate],
  );

  const onViewableItemsChanged = React.useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<FeedListRow>[] }) => {
      const nextSeen = new Set(viewableItems.map(({ item }) => item.id));
      seen.current = nextSeen;
      for (const [id, timer] of impressionTimers.current) {
        if (!nextSeen.has(id) || !listActive.current) {
          clearTimeout(timer);
          impressionTimers.current.delete(id);
        }
      }
      if (listActive.current) {
        for (const { item } of viewableItems) {
          const spot = item.item;
          if (impressionTimers.current.has(spot.id)) continue;
          impressionTimers.current.set(
            spot.id,
            setTimeout(() => {
              impressionTimers.current.delete(spot.id);
              if (listActive.current) latest.current.recordSpotImpression?.(spot);
            }, 500),
          );
        }
      }
      const indexes = viewableItems.flatMap(({ index }) => (index === null ? [] : [index]));
      // No row is viewable in the map state. Keep the current players then, so
      // going back to the map does not stop a playing video.
      if (indexes.length) videoGate.setOpenIds(spotIdsAroundViewport(rows.current, indexes));
    },
    [videoGate],
  );

  // A new list under the cards starts over (its rows mount one by one); over
  // the whole screen the rows change in place.
  const mounted = React.useRef({ listKey, epoch: 0 });
  if (mounted.current.listKey !== listKey) mounted.current = { listKey, epoch: mounted.current.epoch + (covered ? 1 : 0) };
  // A list that was shown keeps its rows when the cards cover it again:
  // dropping them would build them anew at each opening.
  const shownEpoch = React.useRef<number | null>(covered ? null : 0);
  if (!covered) shownEpoch.current = mounted.current.epoch;
  const unseen = covered && shownEpoch.current !== mounted.current.epoch;

  const keyExtractor = React.useCallback((row: FeedListRow) => cellKey(scope, row.id), [scope]);

  const paged = !other;
  const onEndReached = React.useCallback(() => {
    const { loadSpots, loading: busy, loadingMore: busyMore } = latest.current;
    if (!paged) return onOtherEnd.current?.();
    if (!feedMore.get() || busyMore || busy) return;
    void loadSpots(true);
  }, [paged]);

  const onScroll = React.useCallback(({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { feedScrolledRef, loadSpots, loading: busy, loadingMore: busyMore } = latest.current;
    feedScrolledRef.current = nativeEvent.contentOffset.y > FEED_SCROLLED_PX;
    scroll?.onOffset(nativeEvent.contentOffset.y);
    if (!paged || !feedMore.get() || busyMore || busy) return;
    const remaining = nativeEvent.contentSize.height - nativeEvent.layoutMeasurement.height - nativeEvent.contentOffset.y;
    if (remaining <= nativeEvent.layoutMeasurement.height * 0.5) {
      void loadSpots(true);
    }
  }, [paged, scroll]);
  const onScrollEnd = React.useCallback(
    ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => scroll?.onOffset(nativeEvent.contentOffset.y),
    [scroll],
  );

  const empty = !displayedSpots.length;
  const { feedbackAvailable } = ctx;
  const endNoteCtx = React.useMemo<FeedEndNoteContext>(
    () => ({ demo, feedbackAvailable, language, openFeedback: () => latest.current.openFeedback() }),
    [demo, feedbackAvailable, language],
  );
  const listFooter = React.useMemo(
    () => <FeedListFooter ctx={endNoteCtx} bottomUiInset={bottomUiInset} empty={empty} loadingMore={loadingMore} showEndNote={paged && !hasMoreSpots && !empty} />,
    [bottomUiInset, empty, endNoteCtx, hasMoreSpots, loadingMore, paged],
  );
  const { activeFeedArea, feedFollowingOnly } = ctx;
  const emptyCtx = React.useMemo<FeedEmptyContext>(
    () => ({
      activeFeedArea,
      activeHubId,
      feedFollowingOnly,
      language,
      readOnlyGuest,
      selectFeedAudience: (followingOnly) => latest.current.selectFeedAudience(followingOnly),
      startPlacing: () => latest.current.startPlacing(),
      t,
    }),
    [activeFeedArea, activeHubId, feedFollowingOnly, language, readOnlyGuest, t],
  );
  const otherEmpty = other?.empty;
  const listEmpty = React.useMemo(
    () => otherEmpty ?? <FeedListEmpty ctx={emptyCtx} failed={feedLoadFailed} loading={loading} onRetry={refreshFeed} />,
    [emptyCtx, feedLoadFailed, loading, otherEmpty, refreshFeed],
  );

  return (
    <FlatList
      key={mounted.current.epoch}
      ref={listRef}
      data={listRows}
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
      keyExtractor={keyExtractor}
      maintainVisibleContentPosition={KEEP_READ_ROW}
      ItemSeparatorComponent={FeedSeparator}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.25}
      onScroll={onScroll}
      scrollEventThrottle={250}
      onScrollBeginDrag={scroll?.onScrollBeginDrag}
      onScrollEndDrag={onScrollEnd}
      onMomentumScrollEnd={onScrollEnd}
      onContentSizeChange={scroll?.onContentSizeChange}
      ListFooterComponent={listFooter}
      ListEmptyComponent={listEmpty}
      initialNumToRender={covered ? 1 : 4}
      maxToRenderPerBatch={covered ? 1 : 4}
      updateCellsBatchingPeriod={50}
      windowSize={unseen ? 1 : 7}
      removeClippedSubviews={Platform.OS === "android"}
      renderItem={renderItem}
      viewabilityConfig={VIEWABILITY_CONFIG}
      onViewableItemsChanged={onViewableItemsChanged}
    />
  );
});
