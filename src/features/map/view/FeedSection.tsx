import type { CameraRef } from "@maplibre/maplibre-react-native";
import React, { useCallback, useDeferredValue, useMemo, useRef, useState, type RefObject } from "react";
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useDerivedValue } from "react-native-reanimated";

import type { FeedHub, SpotWithMetrics } from "../../../app/types";
import { SHELL_COPY } from "../../../i18n/shellCopy";
import { topicFromHubId } from "../../../lib/text";
import { Icon } from "../../../ui/controls/Icon";
import { useMotion } from "../../../ui/motion/motion";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space, type } from "../../../ui/tokens/webTokens";
import type { FeedArea } from "../feed/feedArea";
import { feedListKey } from "../feed/feedScrollMemory";
import { mapPlaceChoice } from "../feed/mapPlaceChoice";
import { LIST_TOP_ROW, type FeedSheet } from "../feed/useFeedSheet";
import { useFeedScrollMemory } from "../feed/useFeedScrollMemory";
import { feedChips } from "../hubPresentation";
import type { MapCamera } from "../navigation/phoneState";
import { mapCameraApi } from "./mapCameraApi";
import { MAP_TOP_BAR_HEIGHT } from "./useSpotOverlays";
import { cardRowLayout } from "../feed/cardRowLayout";
import { CardRowPlaceholder, type CardFormat } from "./FeedCard";
import { feedMore } from "../feed/feedListReadiness";
import { KeptCardRows } from "./KeptCardRows";
import { feedCardMark } from "./useFeedCardMarks";
import { FeedList, type FeedListContext, type FeedListRow } from "./FeedList";
import { FeedListFade } from "./FeedListFade";
import { FeedEmpty } from "./FeedListStates";
import { FeedLoadError } from "./FeedLoadError";
import { FeedProgress } from "./FeedProgress";
import { useCoveredList } from "./useCoveredList";
import { FEED_SWITCHER_HEIGHT, FeedSwitcher } from "./FeedSwitcher";
import { COUNTRY_PANEL_COPY } from "../countryPanel";
import { useCountryShown } from "../countryView";
import type { OpenSpotGroup } from "../feed/useSpotGroupPanel";
import { CityCards, CountryRows, type CountryPanelContext } from "./CountryPanel";
import { FEED_LIST_END_ROOM } from "./FeedList";
import { SpotGroupFeed, SpotGroupHeader, type SpotGroupFeedContext } from "./SpotGroupFeed";

const CAPTION_LINE = 56;
// The list state's line: the feed names right under the top row, 4dp and the
// border line. The map state keeps 12dp over the names for the handle.
const LIST_LINE = FEED_SWITCHER_HEIGHT + space[1] + 1;
const LIST_LIFT = CAPTION_LINE - LIST_LINE;
const HANDLE = { width: 38, height: 4, top: 5 } as const;
const CARDS_FADE = 80;

export type FeedSectionContext = FeedListContext &
  CountryPanelContext &
  Omit<SpotGroupFeedContext, "spotGroup" | keyof FeedListContext> & { spotGroup: OpenSpotGroup | null } &
  Pick<FeedSheet, "feedSheetLevel" | "feedShown" | "feedStops" | "listTopHeight" | "makeFeedDrag" | "snapFeedSheet"> & {
    activeFeedArea?: FeedArea | null;
    camera: RefObject<CameraRef | null>;
    clearFeedArea?: () => void;
    closeTopicHub: () => void;
    feedCardRequest?: { id: string } | null;
    feedHeaderSubtitle: string;
    feedHeaderTitle: string;
    // The posts on screen are the list of the chosen feed; right after a
    // switch they are still the old feed's posts that fit the new one.
    feedListReady: boolean;
    feedRefreshing: boolean;
    feedStale: boolean;
    mapZoomRef: RefObject<number | null>;
    primaryFeedHubs: FeedHub[];
    selectFeedChip: (chipId: string) => void;
    topUiInset?: number;
  };

// Phone: two states and nothing between them. The map with the feed names
// and one row of cards under it, or the list over the whole screen.
export function FeedSection({ ctx }: { ctx: FeedSectionContext }) {
  const { colors } = useUiTheme();
  const { reduced } = useMotion();
  const countryShown = useCountryShown();
  const { width } = useWindowDimensions();
  const { feedShown, feedStops, listTopHeight, feedSheetLevel: level, language, bottomUiInset } = ctx;
  const listRef = useRef<FlatList<FeedListRow>>(null);
  const [restart, setRestart] = useState(0);
  // The rows and the cards are the heaviest part of the screen: they follow in
  // a later, interruptible render, so a tap on a feed name shows at once.
  const listCtx = useDeferredValue(ctx);
  const cardsRestart = useDeferredValue(restart);
  const cardsReady = useDeferredValue(ctx.feedListReady);
  const rows = useCoveredList(listCtx, level === "peek", feedShown, feedStops.peek);
  const listKey = feedListKey(rows.listCtx);
  const listScroll = useFeedScrollMemory(listRef, listKey);
  const { makeFeedDrag } = ctx;
  const headerDrag = useMemo(() => makeFeedDrag(), [makeFeedDrag]);
  const topDrag = useMemo(() => makeFeedDrag(), [makeFeedDrag]);

  const frameStyle = useAnimatedStyle(() => ({ transform: [{ translateY: feedStops.full - feedShown.value }] }));
  const topRowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(feedShown.value, [feedStops.peek, feedStops.full], [0, 1], Extrapolation.CLAMP),
  }));
  const { stale } = rows;
  const cardsStyle = useAnimatedStyle(() => ({
    opacity: Math.max(stale.value, interpolate(feedShown.value, [feedStops.peek, feedStops.peek + CARDS_FADE], [1, 0], Extrapolation.CLAMP)),
  }));

  const grouped = level === "full" && !!ctx.spotGroup;
  const rowsLift = grouped ? 0 : LIST_LIFT;
  // How much of the list state shows, 0 to 1.
  const listShown = useDerivedValue(() => interpolate(feedShown.value, [feedStops.peek, feedStops.full], [0, 1], Extrapolation.CLAMP), [feedStops]);
  // The cards cover the rows in the map state: those are not drawn then.
  const rowsStyle = useAnimatedStyle(() => ({
    opacity: feedShown.value > feedStops.peek && stale.value < 1 ? 1 : 0,
    transform: [{ translateY: -rowsLift * listShown.value }],
  }), [feedStops, rowsLift, stale]);
  const namesStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -(CAPTION_LINE - FEED_SWITCHER_HEIGHT) * listShown.value }] }));
  const handleStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -LIST_TOP_ROW * listShown.value }] }));

  const chips = feedChips(ctx.primaryFeedHubs, ctx);
  const choose = (chipId: string) => {
    mapPlaceChoice.chose();
    setRestart((value) => value + 1);
    listScroll.restartNext();
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    if (ctx.activeFeedArea) ctx.clearFeedArea?.();
    if (!chips.find((chip) => chip.id === chipId)?.active) ctx.selectFeedChip(chipId);
  };
  const { camera, openSpotDetail } = ctx;
  const onFocusCard = useCallback(
    (spot: SpotWithMetrics) =>
      mapCameraApi(camera).focusSpot(spot, {
        topInset: (ctx.topUiInset ?? 0) + MAP_TOP_BAR_HEIGHT,
        bottomInset: feedStops.peek,
        reducedMotion: reduced,
      }),
    [camera, ctx.topUiInset, feedStops.peek, reduced],
  );
  const { formatEventTag, formatFeedDistance, formatFeedTimestamp, t } = ctx;
  const cardFormat = useMemo<CardFormat>(
    () => ({ anonymousLabel: t.anonymousPost, anonymousName: t.anonymousAuthor, formatEventTag, formatFeedDistance, formatFeedTimestamp, language }),
    [formatEventTag, formatFeedDistance, formatFeedTimestamp, language, t],
  );
  const onRestoreCamera = useCallback((next: MapCamera) => mapCameraApi(camera).jumpTo(next), [camera]);
  const onCardInView = useCallback((spot: SpotWithMetrics | null) => feedCardMark.set(spot?.id ?? null), []);
  const latestFeed = useRef(ctx);
  latestFeed.current = ctx;
  const onNearEnd = useCallback(() => {
    const { loadSpots, loading, loadingMore } = latestFeed.current;
    if (feedMore.get() && !loading && !loadingMore) void loadSpots(true);
  }, []);

  const mapState = level === "peek";
  const spotGroup = mapState ? null : ctx.spotGroup;
  const country = countryShown && !ctx.spotGroup;
  const cardsHeight = feedStops.peek - CAPTION_LINE - bottomUiInset;
  const cardHeight = cardsHeight - space[3];
  const covered = ctx.fullScreenOpen;
  const copy = SHELL_COPY[language];

  return (
    <Animated.View
      pointerEvents={covered ? "none" : "box-none"}
      importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
      style={[{ position: "absolute", left: 0, right: 0, bottom: 0, height: listTopHeight + feedStops.full }, frameStyle]}
    >
      <GestureDetector gesture={topDrag}>
        <Animated.View
          pointerEvents={mapState ? "none" : "auto"}
          style={[
            { backgroundColor: colors.canvas },
            spotGroup ? { minHeight: listTopHeight, paddingTop: listTopHeight - LIST_TOP_ROW } : { height: listTopHeight, justifyContent: "flex-end" },
            topRowStyle,
          ]}
        >
          {/* A place's group puts its header here, beside the search and
              account buttons, as on the web phone; no "Ten obszar" then. */}
          {spotGroup ? (
            <SpotGroupHeader ctx={{ ...ctx, spotGroup }} topRow />
          ) : (
            <View style={{ height: CAPTION_LINE, justifyContent: "center", paddingLeft: space[4] }}>
              {ctx.activeFeedArea && !country && !ctx.feedStale && !topicFromHubId(ctx.activeHubId) ? (
                <Text style={[type.label, { color: colors.textSecondary }]}>{copy.feedAreaTitle}</Text>
              ) : null}
            </View>
          )}
        </Animated.View>
      </GestureDetector>
      <View
        accessibilityLabel={ctx.feedHeaderTitle}
        style={{ flex: 1, backgroundColor: colors.canvas, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet }}
      >
        <GestureDetector gesture={headerDrag}>
          <View style={{ display: spotGroup ? "none" : "flex", height: CAPTION_LINE }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.showList}
              disabled={!mapState}
              onPress={() => ctx.snapFeedSheet("full")}
              style={StyleSheet.absoluteFill}
            />
            <Animated.View pointerEvents="box-none" style={[{ marginTop: CAPTION_LINE - FEED_SWITCHER_HEIGHT }, namesStyle]}>
              {country && !mapState ? (
                <Text numberOfLines={1} style={[type.section, { height: FEED_SWITCHER_HEIGHT, paddingLeft: space[4], textAlignVertical: "center", color: colors.textPrimary }]}>
                  {COUNTRY_PANEL_COPY[language].title}
                </Text>
              ) : (
                <FeedSwitcher
                  chips={chips}
                  caption={ctx.feedHeaderTitle}
                  subtitle={mapState ? undefined : ctx.feedHeaderSubtitle}
                  language={language}
                  onSelect={choose}
                  onCloseTopic={ctx.closeTopicHub}
                  title={country ? COUNTRY_PANEL_COPY[language].title : undefined}
                />
              )}
            </Animated.View>
          </View>
        </GestureDetector>
        <View style={{ flex: 1 }}>
          <Animated.View pointerEvents={mapState ? "none" : "auto"} style={[{ flex: 1, marginBottom: -rowsLift }, rowsStyle]}>
            {spotGroup ? null : <View style={{ position: "absolute", left: 0, right: 0, top: -1, height: 1, backgroundColor: colors.border }} />}
            {spotGroup || mapState ? null : <FeedProgress active={ctx.feedRefreshing} width={width} />}
            {spotGroup ? (
              <SpotGroupFeed ctx={{ ...ctx, spotGroup }} width={width} header={false} />
            ) : country ? (
              <CountryRows ctx={ctx} bottomRoom={FEED_LIST_END_ROOM + bottomUiInset} />
            ) : (
              <FeedList ctx={rows.listCtx} listRef={listRef} listKey={listKey} covered={mapState} width={width} scroll={listScroll.scroll} />
            )}
          </Animated.View>
          {/* Taller than the cards by the bottom inset, so the list kept under them never shows in that strip. */}
          <Animated.View
            pointerEvents={mapState ? "box-none" : "none"}
            style={[{ position: "absolute", left: 0, right: 0, top: 0, height: cardsHeight + bottomUiInset, backgroundColor: colors.canvas }, cardsStyle]}
          >
            {country ? (
              <CityCards ctx={ctx} width={width} height={cardHeight} />
            ) : listCtx.displayedSpots.length ? (
              <KeptCardRows
                feed={`${listCtx.activeHubId}:${listCtx.feedFollowingOnly}`}
                spots={listCtx.displayedSpots}
                language={language}
                restartKey={`${listCtx.activeHubId}:${listCtx.feedFollowingOnly}:${cardsRestart}`}
                topic={!!topicFromHubId(listCtx.activeHubId)}
                onRestoreCamera={onRestoreCamera}
                width={width}
                height={cardHeight}
                onFocusCard={onFocusCard}
                onOpenCard={openSpotDetail}
                format={cardFormat}
                covered={covered || !mapState}
                onCardInView={onCardInView}
                onImpression={ctx.recordSpotImpression}
                cardRequest={ctx.feedCardRequest}
                listReady={cardsReady}
                onNearEnd={onNearEnd}
              />
            ) : listCtx.loading ? (
              <CardRowPlaceholder label={copy.loading} cardWidth={cardRowLayout(width, 2).cardWidth} height={cardHeight} />
            ) : listCtx.feedLoadFailed ? (
              <FeedLoadError inline language={language} onRetry={ctx.refreshFeed} />
            ) : (
              <FeedEmpty inline ctx={listCtx} />
            )}
          </Animated.View>
        </View>
        {/* Always mounted, so a snap builds no views; hidden in the map state. */}
        <View
          collapsable={false}
          pointerEvents={mapState ? "none" : "box-none"}
          importantForAccessibility={mapState ? "no-hide-descendants" : "auto"}
          style={[StyleSheet.absoluteFill, { opacity: mapState ? 0 : 1 }]}
        >
          <FeedListFade bottomInset={bottomUiInset} />
          <Pressable
            accessibilityRole="button"
            onPress={() => ctx.snapFeedSheet("peek")}
            style={({ pressed }) => ({
              position: "absolute",
              alignSelf: "center",
              bottom: bottomUiInset + 22,
              minHeight: 44,
              flexDirection: "row",
              alignItems: "center",
              gap: space[2],
              paddingHorizontal: 18,
              borderRadius: radius.pill,
              borderWidth: 1,
              borderColor: colors.borderStrong,
              backgroundColor: pressed ? colors.surfaceHover : colors.surfaceRaised,
            })}
          >
            <Icon name="map-outline" size={18} color={colors.textPrimary} />
            <Text style={[type.label, { fontSize: 14, color: colors.textPrimary }]}>{copy.showMap}</Text>
          </Pressable>
        </View>
      </View>
      <Animated.View
        pointerEvents="none"
        style={[
          { position: "absolute", alignSelf: "center", top: listTopHeight + HANDLE.top, width: HANDLE.width, height: HANDLE.height, borderRadius: radius.pill, backgroundColor: colors.borderStrong },
          handleStyle,
        ]}
      />
    </Animated.View>
  );
}
