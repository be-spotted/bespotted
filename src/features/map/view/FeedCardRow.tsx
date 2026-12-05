import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FlatList } from "react-native";
import Animated, { runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import type { SpotWithMetrics } from "../../../app/types";
import { playHaptic, type HapticKind } from "../../../lib/haptics";
import { bsEasing, useMotion } from "../../../ui/motion/motion";
import { swipeBetween, type RowStop } from "../feed/cardSwipe";
import { CARD_GAP, CARD_GUTTER, cardIndexAfterChange, cardIndexAt, cardIndexOnRelease, cardRowLayout } from "../feed/cardRowLayout";
import type { MapCamera } from "../navigation/phoneState";
import { restsAt, useCardRowMemory } from "../feed/useCardRowMemory";
import { mapView } from "./mapViewStore";
import { cardRowSwipe, type FeedCardRowProps } from "../shell/feedCardRow";
import { FeedCard, type CardFormat } from "./FeedCard";

// After a tap on a feed name the map follows the first card while the new
// feed's list comes in. It must end, or a live reload long after would pull a
// map the person has since moved.
const FOLLOW_MS = 5000;
// Load the next page while this many cards are still ahead.
const CARDS_AHEAD = 3;
const ENTRY_MS = 420;
const ENTRY_TRAVEL = 0.4;
// Felt each time the swiped row takes another card, like a detent.
const CARD_SNAP: HapticKind = "cardSnap";

// The glide-in plays once per app run, never when the row comes back from a
// post, a sheet or the list, nor on a feed switch.
let enteredThisRun = false;

export type FeedCardRowExtras = {
  format: CardFormat;
  // Something covers the row (the list, a post, a panel): the entry waits.
  covered: boolean;
  // The card in view, for the shell to mark its pin; null when there is none.
  onCardInView?: (spot: SpotWithMetrics | null) => void;
  onImpression?: (spot: SpotWithMetrics) => void;
  // A pin tapped on the map brings its card; a new object each tap.
  cardRequest?: { id: string } | null;
  onNearEnd?: () => void;
  // The row's posts are its feed's own list: after a switch the camera waits.
  listReady: boolean;
  // The row shows a topic list (a #tag).
  topic?: boolean;
  // Puts back the camera the row saw before something covered it.
  onRestoreCamera?: (camera: MapCamera) => void;
  // A row made for a feed switched to: it starts as a restarted row does,
  // and the map follows its first card.
  switchedTo?: boolean;
};

type RowMark = { key: string; id: string | null; index: number; camera: MapCamera | null };

const AnimatedFlatList = Animated.createAnimatedComponent(FlatList<SpotWithMetrics>);

const keyOf = (spot: SpotWithMetrics) => spot.id;

// Phone map state: the feed as one row of post cards under the map
// (docs/UI_GUIDELINES.md, "Phone"). One card per snap; the card the row will
// stop on moves the map as the finger lifts; a feed switch starts again at the
// first card and the map follows it; a tap opens the post.
export function FeedCardRow(props: FeedCardRowProps & FeedCardRowExtras) {
  const { spots, restartKey, width, height, format, covered, onFocusCard, onOpenCard, onCardInView, onImpression, cardRequest, listReady, onNearEnd, topic = false, onRestoreCamera, switchedTo = false } = props;
  const { reduced } = useMotion();
  const { cardWidth, interval, offsets } = useMemo(() => cardRowLayout(width, spots.length), [spots.length, width]);
  const listRef = useRef<FlatList<SpotWithMetrics>>(null);
  const scrollX = useSharedValue(0);
  // The finger's swipe and the glide after it, on the UI thread.
  const swiping = useSharedValue(false);
  const feltIndex = useSharedValue(-1);
  const rowStops = useSharedValue<RowStop[]>([]);
  const [inViewId, setInViewId] = useState<string | null>(spots[0]?.id ?? null);

  const latest = useRef({ spots, offsets, listReady, onFocusCard, onCardInView, onImpression, onNearEnd, onRestoreCamera });
  latest.current = { spots, offsets, listReady, onFocusCard, onCardInView, onImpression, onNearEnd, onRestoreCamera };
  const inViewRef = useRef<{ id: string | null; index: number }>({ id: inViewId, index: 0 });
  const dragStart = useRef(0);
  // The camera already went to the card the row is stopping on.
  const movedFor = useRef<string | null>(null);
  // A scroll the code started (a restored card, a tapped pin) moves no map.
  const quiet = useRef(false);
  const followUntil = useRef(0);
  const seenRestart = useRef(switchedTo ? "" : restartKey);
  const noteFlight = useRef(() => {});
  const seenTopic = useRef(topic);
  // The row a topic list replaced, and that row waiting to come back.
  const beforeTopic = useRef<RowMark | null>(null);
  const restoring = useRef<(RowMark & { until: number }) | null>(null);

  const show = useCallback((index: number, moveCamera: boolean) => {
    const { spots: list, onFocusCard: focusCamera, onCardInView: mark, onNearEnd: nearEnd } = latest.current;
    const spot = list[index];
    inViewRef.current = { id: spot?.id ?? null, index };
    setInViewId(spot?.id ?? null);
    mark?.(spot ?? null);
    if (!spot) return;
    if (moveCamera && movedFor.current !== spot.id) {
      movedFor.current = spot.id;
      noteFlight.current();
      focusCamera(spot);
    }
    if (index >= list.length - CARDS_AHEAD) nearEnd?.();
  }, []);

  useEffect(() => {
    if (covered || !inViewId) return;
    const timer = setTimeout(() => {
      const spot = latest.current.spots.find((item) => item.id === inViewId);
      if (spot) latest.current.onImpression?.(spot);
    }, 500);
    return () => clearTimeout(timer);
  }, [covered, inViewId]);

  const onBeginDrag = useCallback((x: number) => {
    dragStart.current = x;
    quiet.current = false;
    followUntil.current = 0;
    movedFor.current = inViewRef.current.id;
  }, []);

  // The finger is off: the map starts for the card the row will stop on
  // while the row still glides there.
  const onEndDrag = useCallback(
    (x: number, flung: boolean) => show(cardIndexOnRelease(latest.current.offsets, dragStart.current, x, flung), true),
    [show],
  );

  const onSettle = useCallback(
    (x: number) => {
      const moveCamera = !quiet.current;
      quiet.current = false;
      show(cardIndexAt(latest.current.offsets, x), moveCamera);
    },
    [show],
  );

  const onScroll = useAnimatedScrollHandler(
    {
      onScroll: (event) => {
        const x = event.contentOffset.x;
        scrollX.value = x;
        if (!swiping.value) return;
        if (!reduced) cardRowSwipe.value = swipeBetween(rowStops.value, x);
        const stops = rowStops.value;
        let nearest = 0;
        for (let index = 1; index < stops.length; index += 1) {
          if (Math.abs(stops[index].left - x) < Math.abs(stops[nearest].left - x)) nearest = index;
        }
        if (feltIndex.value >= 0 && nearest !== feltIndex.value) runOnJS(playHaptic)(CARD_SNAP);
        feltIndex.value = nearest;
      },
      onBeginDrag: (event) => {
        swiping.value = true;
        runOnJS(onBeginDrag)(event.contentOffset.x);
      },
      onEndDrag: (event) => {
        runOnJS(onEndDrag)(event.contentOffset.x, Math.abs(event.velocity?.x ?? 0) > 0.05);
      },
      onMomentumEnd: (event) => {
        runOnJS(onSettle)(event.contentOffset.x);
        swiping.value = false;
        feltIndex.value = -1;
        cardRowSwipe.value = null;
      },
    },
    [onBeginDrag, onEndDrag, onSettle, reduced],
  );

  const scrollToIndex = useCallback((index: number, animated: boolean) => {
    const x = latest.current.offsets[index] ?? 0;
    if (Math.abs(scrollX.value - x) < 1) return false;
    quiet.current = true;
    listRef.current?.scrollToOffset({ offset: x, animated });
    if (!animated) scrollX.value = x;
    return true;
  }, [scrollX]);

  // Back from a post, a sheet, a group or the list: the card and the camera
  // the row left, in place.
  const restoreRow = useCallback(
    (index: number, camera: MapCamera | null) => {
      if (camera && !restsAt(camera)) latest.current.onRestoreCamera?.(camera);
      if (index < 0) return;
      followUntil.current = 0;
      movedFor.current = latest.current.spots[index]?.id ?? null;
      scrollToIndex(index, false);
      show(index, false);
      if (!camera) {
        movedFor.current = null;
        show(index, true);
      }
    },
    [scrollToIndex, show],
  );
  noteFlight.current = useCardRowMemory({ covered, feed: restartKey, spots, inView: inViewRef, restore: restoreRow }).noteFlight;

  // A tap on a feed name: the row restarts at its first card, in the frame
  // it shows again, and the map follows that card while the new list loads.
  useLayoutEffect(() => {
    if (seenRestart.current === restartKey) return;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [restartKey]);
  // A topic list starts the same way; closing it gives back the row it
  // replaced, on the card that was in view.
  useEffect(() => {
    if (seenRestart.current === restartKey) return;
    const wasTopic = seenTopic.current;
    if (topic && !wasTopic) beforeTopic.current = { key: seenRestart.current, ...inViewRef.current, camera: mapView.getCamera() };
    const back = !topic && wasTopic && beforeTopic.current?.key === restartKey ? beforeTopic.current : null;
    if (!topic) beforeTopic.current = null;
    seenRestart.current = restartKey;
    seenTopic.current = topic;
    restoring.current = back ? { ...back, until: Date.now() + FOLLOW_MS } : null;
    followUntil.current = back ? 0 : Date.now() + FOLLOW_MS;
    movedFor.current = null;
    inViewRef.current = { id: null, index: 0 };
    scrollX.value = 0;
  }, [restartKey, scrollX, topic]);

  // A new list keeps the card in view while its post is in it, else the card
  // nearest where it was. It only moves the mark, so a reload never cuts off a
  // locate or search flight; while following a feed switch the map goes to
  // the first card.
  const idsKey = spots.map(keyOf).join("\n");
  useEffect(() => {
    const ids = idsKey ? idsKey.split("\n") : [];
    rowStops.value = ids.map((id, index) => ({ id, left: offsets[index] ?? 0 }));
  }, [idsKey, offsets, rowStops]);
  useEffect(() => {
    const ids = idsKey ? idsKey.split("\n") : [];
    if (Date.now() < followUntil.current) {
      show(0, latest.current.listReady);
      return;
    }
    const back = restoring.current;
    if (back) {
      const found = back.id ? ids.indexOf(back.id) : -1;
      if (found >= 0 || Date.now() > back.until) {
        restoring.current = null;
        restoreRow(found >= 0 ? found : cardIndexAfterChange(ids, back.id, back.index), back.camera);
        return;
      }
    }
    const { id, index } = inViewRef.current;
    const next = cardIndexAfterChange(ids, id, index);
    scrollToIndex(next, false);
    show(next, false);
  }, [idsKey, restartKey, restoreRow, scrollToIndex, show]);

  useEffect(() => {
    if (listReady && Date.now() < followUntil.current) show(0, true);
  }, [listReady, show]);

  useEffect(() => {
    if (!cardRequest) return;
    const index = latest.current.spots.findIndex((spot) => spot.id === cardRequest.id);
    if (index < 0) return;
    followUntil.current = 0;
    movedFor.current = cardRequest.id;
    if (!scrollToIndex(index, !reduced)) quiet.current = false;
    show(index, false);
  }, [cardRequest, reduced, scrollToIndex, show]);

  useEffect(
    () => () => {
      latest.current.onCardInView?.(null);
      cardRowSwipe.value = null;
    },
    [],
  );

  const entry = useSharedValue(enteredThisRun || reduced ? 1 : 0);
  useEffect(() => {
    if (enteredThisRun || covered || !spots.length) return;
    enteredThisRun = true;
    entry.value = reduced ? 1 : withTiming(1, { duration: ENTRY_MS, easing: bsEasing });
  }, [covered, entry, reduced, spots.length]);
  const entryStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, entry.value * 3),
    transform: [{ translateX: (1 - entry.value) * width * ENTRY_TRAVEL }],
  }), [width]);

  const single = spots.length === 1;
  const renderItem = useCallback(
    ({ item, index }: { item: SpotWithMetrics; index: number }) => (
      <FeedCard
        item={item}
        format={format}
        width={cardWidth}
        height={height}
        offset={offsets[index] ?? 0}
        interval={interval}
        scrollX={scrollX}
        depth={!single && !reduced}
        inView={item.id === inViewId}
        dimmed={!!inViewId && item.id !== inViewId}
        onOpen={onOpenCard}
      />
    ),
    [cardWidth, format, height, interval, inViewId, offsets, onOpenCard, reduced, scrollX, single],
  );

  return (
    <Animated.View style={entryStyle}>
      <AnimatedFlatList
        ref={listRef}
        horizontal
        data={spots}
        extraData={inViewId}
        keyExtractor={keyOf}
        renderItem={renderItem}
        getItemLayout={(_, index) => ({ length: cardWidth, offset: CARD_GUTTER + interval * index, index })}
        showsHorizontalScrollIndicator={false}
        snapToOffsets={offsets}
        decelerationRate="fast"
        disableIntervalMomentum
        overScrollMode="never"
        contentContainerStyle={{ paddingHorizontal: CARD_GUTTER, gap: CARD_GAP }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        initialNumToRender={3}
        maxToRenderPerBatch={4}
        windowSize={5}
        style={{ height }}
      />
    </Animated.View>
  );
}
