import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

import type { SpotWithMetrics } from "@shared/app/types";
import { PLACE_HUB_MAX_ZOOM } from "@shared/features/map/placeHubs";

import { rowReturn } from "@shared/features/map/navigation/phoneState";
import { playHaptic } from "../../lib/haptics";
import { cardSwipe, swipeBetween, type RowStop } from "./cardSwipe";
import { useSpotHoverStore } from "./spotHover";
import { useAfterLayout } from "./useAfterLayout";
import { easeOutCubic, pinDistancePx, planFeedCameraMove } from "@shared/features/map/feed/feedCamera";
import type { FeedRow } from "./useFeedRowMemory";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

// Fallback for browsers without `scrollend`.
const SETTLE_DELAY_MS = 120;
// Street level, past the hubs and clusters, so the focused post has a pin of
// its own to grow.
const FOCUS_ZOOM = PLACE_HUB_MAX_ZOOM + 0.2;
// Height of the search and account buttons over the top of the map.
const TOP_CONTROLS_PX = 64;
// How long after a tap on a feed name the map follows the first card while
// the new feed's list comes in. It must end, or a live reload long after
// would pull a map the person has since moved.
const FOLLOW_MS = 5000;
// The cards a swipe is likely to reach next, the nearest first: the map gets
// their tiles ready while the person reads the card in view.
const NEXT_CARDS = [1, 2, -1];

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const cardsOf = (list: HTMLElement) => Array.from(list.querySelectorAll<HTMLElement>("[data-spot-id]"));

// Where the row stops with this card in view: its left edge on the gutter, or
// the end of the row for the last cards. Layout offsets, not on-screen boxes,
// so the entry slide and the card scaling never change which card is in view.
const snapLeft = (list: HTMLElement, card: HTMLElement, gutter: number) =>
  Math.min(Math.max(0, card.offsetLeft - gutter), list.scrollWidth - list.clientWidth);

const gutterOf = (list: HTMLElement) => parseFloat(getComputedStyle(list).scrollPaddingLeft) || 0;

const cardInView = (list: HTMLElement) => {
  const gutter = gutterOf(list);
  let best: HTMLElement | undefined;
  let bestGap = Infinity;
  for (const card of cardsOf(list)) {
    const gap = Math.abs(snapLeft(list, card, gutter) - list.scrollLeft);
    if (gap < bestGap) {
      best = card;
      bestGap = gap;
    }
  }
  return best;
};

type SnapChangingEvent = Event & { snapTargetInline?: Element | null };

// Phone map state: the card in view acts like a row under the mouse on
// desktop. Its pin grows, and a swipe to it moves the map so the pin sits in
// the map left above the cards.
export function useFeedCardFocus(ctx: MapCtx, row: FeedRow) {
  const store = useSpotHoverStore();
  const listRef = useRef<HTMLDivElement>(null);
  const afterLayout = useAfterLayout(listRef);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // A scroll the code started (a tapped pin, a restored card) must not move the map.
  const quiet = useRef(false);
  // The card the finger's swipe is on, for the tick as the row takes another.
  const feltCard = useRef<string | null>(null);
  // Until the row is moved it stays on its first card, also when the list
  // behind it is replaced: Chrome keeps the old snapped card in view, wherever
  // it lands in the new list.
  const atStart = useRef(true);
  // Until when the map follows the first card after a tap on a feed name.
  const follow = useRef(0);
  const following = () => performance.now() < follow.current;
  const touching = useRef(false);
  // The card the row snaps to once the finger lifts, where the browser says so.
  const snapTarget = useRef<HTMLElement | null>(null);
  // Where the row rests on each card, read once as the finger lands, so the
  // pins can follow the swipe (cardSwipe.ts) without a layout read per frame.
  const swipeStops = useRef<RowStop[] | null>(null);
  const seenRequest = useRef(ctx.feedCardRequest);
  const latest = useRef(ctx);
  latest.current = ctx;
  const rowRef = useRef(row);
  rowRef.current = row;
  // The map is flying to a card the row chose; its end is the camera to keep.
  const rowFlight = useRef(false);
  const expected = useRef("");

  // Where the map ends for a card: its pin in the map left above the cards.
  const landing = useCallback((spot: SpotWithMetrics, zoomFrom: number) => {
    const center: [number, number] = [spot.longitude, spot.latitude];
    const offset: [number, number] = [0, (TOP_CONTROLS_PX - latest.current.feedHeight) / 2];
    return { center, zoom: Math.max(zoomFrom, FOCUS_ZOOM), offset };
  }, []);

  const expectNextCards = useCallback(
    (card: HTMLElement) => {
      const { displayedSpots, feedHeight, mapRef } = latest.current;
      const list = listRef.current;
      const map = mapRef.current;
      if (!list || !map) return;
      const cards = cardsOf(list);
      const at = cards.indexOf(card);
      const zoom = map.getZoom();
      const spots = NEXT_CARDS.flatMap((step) => displayedSpots.find((item) => item.id === cards[at + step]?.dataset.spotId) ?? []);
      const key = `${spots.map((item) => item.id).join()}|${Math.max(zoom, FOCUS_ZOOM)}|${feedHeight}`;
      if (key === expected.current) return;
      expected.current = key;
      map.loadTilesAhead(spots.map((item) => landing(item, zoom)));
    },
    [landing],
  );

  // With no card in view the map stops keeping tiles for the row's cards.
  const expectNoCards = useCallback(() => {
    if (!expected.current) return;
    expected.current = "";
    latest.current.mapRef.current?.loadTilesAhead([]);
  }, []);

  const moveCamera = useCallback((spot: SpotWithMetrics) => {
    const map = latest.current.mapRef.current;
    const from = map?.getCenter();
    if (!map || !from) return;
    const zoomFrom = map.getZoom();
    const { center, zoom, offset } = landing(spot, zoomFrom);
    const move = planFeedCameraMove({
      distancePx: pinDistancePx(from, center, zoomFrom, offset),
      zoomFrom,
      zoomTo: zoom,
      screenPx: window.innerWidth,
      reducedMotion: reducedMotion(),
    });
    if (move.kind === "none") return;
    rowFlight.current = true;
    map.flyTo({
      center,
      zoom,
      offset,
      duration: move.kind === "jump" ? 0 : move.duration,
      ...(move.kind === "ease" ? { easing: easeOutCubic } : {}),
      fly: move.kind === "fly",
    });
  }, [landing]);

  const focus = useCallback(
    (move: boolean, force = false, target?: HTMLElement) => {
      const list = listRef.current;
      const card = target ?? (list ? cardInView(list) : undefined);
      const spot = card
        ? latest.current.displayedSpots.find((item) => item.id === card.dataset.spotId)
        : undefined;
      if (!spot) {
        latest.current.setFeedCardId(null);
        expectNoCards();
        return;
      }
      const current = store?.get();
      const changed = current?.id !== spot.id || current.source !== "feed";
      latest.current.setFeedCardId(spot.id);
      const { feed, memory } = rowRef.current;
      memory.current = {
        ...memory.current,
        feed,
        cardId: spot.id,
        cardAt: [spot.longitude, spot.latitude],
        restart: false,
      };
      // A pin under the mouse keeps its own mark until the mouse leaves it.
      if (current?.source !== "map") {
        store?.set({ id: spot.id, source: "feed", coordinate: [spot.longitude, spot.latitude] });
      }
      if (move && (changed || force)) moveCamera(spot);
      if (card) expectNextCards(card);
    },
    [expectNextCards, expectNoCards, moveCamera, store],
  );

  const settle = useCallback(() => {
    clearTimeout(settleTimer.current);
    const force = following();
    focus(!quiet.current || force, force);
    quiet.current = false;
    // After the focus, so the pins know the card the swipe ended on.
    swipeStops.current = null;
    cardSwipe.set(null);
    feltCard.current = null;
  }, [focus]);

  const scheduleSettle = useCallback(() => {
    clearTimeout(settleTimer.current);
    if (!touching.current) settleTimer.current = setTimeout(settle, SETTLE_DELAY_MS);
  }, [settle]);

  const onScroll = useCallback(() => {
    const list = listRef.current;
    if (list && !quiet.current && list.scrollLeft > 1) {
      atStart.current = false;
      follow.current = 0;
    }
    if (list && swipeStops.current && !quiet.current) cardSwipe.set(swipeBetween(swipeStops.current, list.scrollLeft));
    scheduleSettle();
    const { hasMoreSpots, loading, loadingMore, loadSpots } = latest.current;
    if (!list || !hasMoreSpots || loading || loadingMore) return;
    if (list.scrollWidth - list.clientWidth - list.scrollLeft <= list.clientWidth * 2) void loadSpots(true);
  }, [scheduleSettle]);

  const onScrollEnd = useCallback(() => {
    if (!touching.current) settle();
  }, [settle]);

  const onTouchStart = useCallback(() => {
    touching.current = true;
    // A finger on the row takes over a scroll to a tapped pin's card.
    quiet.current = false;
    snapTarget.current = null;
    clearTimeout(settleTimer.current);
    feltCard.current ??= rowRef.current.memory.current.cardId;
    const list = listRef.current;
    if (!list || reducedMotion()) return;
    const gutter = gutterOf(list);
    swipeStops.current = cardsOf(list).map((card) => ({ id: card.dataset.spotId ?? "", left: snapLeft(list, card, gutter) }));
  }, []);

  // The finger is off: the map starts for the card the row snaps to while the
  // row still glides there, so only that card moves it.
  const onTouchEnd = useCallback(() => {
    touching.current = false;
    const target = snapTarget.current;
    snapTarget.current = null;
    if (target?.isConnected && !quiet.current) focus(true, false, target);
    scheduleSettle();
  }, [focus, scheduleSettle]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const onSnapChanging = (event: Event) => {
      const target = (event as SnapChangingEvent).snapTargetInline;
      if (!(target instanceof HTMLElement)) return;
      if (touching.current) snapTarget.current = target;
      // Like a detent: felt each time the swiped row takes another card.
      const id = target.dataset.spotId;
      if (!feltCard.current || quiet.current || !id || id === feltCard.current) return;
      feltCard.current = id;
      playHaptic("cardSnap");
    };
    list.addEventListener("scrollsnapchanging", onSnapChanging);
    return () => list.removeEventListener("scrollsnapchanging", onSnapChanging);
  }, []);

  // Coming back from a post, a sheet, a group or the list: the map state the
  // row left, card and camera, in place before the first paint. The row is
  // scrolled after the browser's layout, which reading it would force.
  useLayoutEffect(() => {
    const list = listRef.current;
    const { feed, memory } = rowRef.current;
    if (!list) return;
    if (memory.current.restart) {
      memory.current.restart = false;
      follow.current = performance.now() + FOLLOW_MS;
      return;
    }
    const { displayedSpots, mapPlaceToken, mapRef } = latest.current;
    const back = rowReturn(memory.current, { feed, placeToken: mapPlaceToken.current, spots: displayedSpots });
    if (!back) return;
    if (back.camera) mapRef.current?.jumpTo(back.camera);
    const spot = back.cardId ? displayedSpots.find((item) => item.id === back.cardId) : undefined;
    if (!spot) return;
    atStart.current = false;
    afterLayout(() => {
      const card = cardsOf(list).find((item) => item.dataset.spotId === spot.id);
      const left = card ? snapLeft(list, card, gutterOf(list)) : 0;
      if (left > 0) {
        quiet.current = true;
        list.scrollLeft = left;
      }
    });
    // Left while the map was still settling on another move: show the card's pin.
    if (!back.camera) moveCamera(spot);
  }, [afterLayout, moveCamera]);

  // Going away, the row keeps the camera the person sees: the end of its own
  // flight to a card, or the last resting camera when something else (a group
  // zooming in) moves the map as the row goes.
  useEffect(() => {
    const map = latest.current.mapRef.current;
    if (!map) return;
    let settled = map.isMoving() ? null : map.getCamera();
    const stop = map.onMoveEnd(() => {
      settled = map.getCamera();
      rowFlight.current = false;
    });
    return () => {
      stop();
      const { memory } = rowRef.current;
      const saved = { ...memory.current, placeToken: latest.current.mapPlaceToken.current };
      const moving = map.isMoving();
      saved.camera = !moving ? map.getCamera() : rowFlight.current ? null : settled;
      memory.current = saved;
      if (!moving || !rowFlight.current) return;
      const stopLanding = map.onMoveEnd(() => {
        stopLanding();
        if (memory.current === saved) saved.camera = map.getCamera();
      });
    };
  }, []);

  // A refreshed list keeps the card in view while its post is still in it.
  useLayoutEffect(() => {
    if (!atStart.current) return;
    afterLayout(() => {
      const list = listRef.current;
      if (!list || !atStart.current) return;
      const { feed, memory } = rowRef.current;
      const { cardId } = memory.current;
      const card =
        cardId && memory.current.feed === feed && !following()
          ? cardsOf(list).find((item) => item.dataset.spotId === cardId)
          : undefined;
      const left = card ? snapLeft(list, card, gutterOf(list)) : 0;
      if (Math.abs(list.scrollLeft - left) < 1) return;
      quiet.current = true;
      list.scrollLeft = left;
    });
  }, [afterLayout, ctx.displayedSpots]);

  // A new list only moves the mark, so a reload never cuts off a locate or
  // search flight; after a tap on a feed name the map follows the first card.
  // Before the paint, so the row never shows without its card in view, but
  // after the browser's own layout, so reading the row forces none.
  useLayoutEffect(() => {
    afterLayout(() => focus(false));
    if (following()) scheduleSettle();
  }, [afterLayout, ctx.displayedSpots, focus, scheduleSettle]);

  // The mouse left a pin: the card in view gets its mark back.
  useEffect(
    () =>
      store?.subscribe(() => {
        if (!store.get()) focus(false);
      }),
    [focus, store],
  );

  // Only a pin tapped while this row is up brings its card; an older tap must
  // not pull a freshly mounted row away from its first or remembered card.
  const request = ctx.feedCardRequest;
  useEffect(() => {
    const list = listRef.current;
    if (!request || !list || request === seenRequest.current) return;
    seenRequest.current = request;
    const card = cardsOf(list).find((item) => item.dataset.spotId === request.id);
    if (!card) return;
    atStart.current = false;
    follow.current = 0;
    quiet.current = true;
    const left = snapLeft(list, card, gutterOf(list));
    list.scrollTo({ left, behavior: reducedMotion() ? "auto" : "smooth" });
    // Already in view: no scroll event will come to clear the flag.
    if (Math.abs(list.scrollLeft - left) < 2) quiet.current = false;
  }, [request]);

  useEffect(
    () => () => {
      clearTimeout(settleTimer.current);
      cardSwipe.set(null);
      const current = store?.get();
      if (current?.source === "feed") store?.release(current.id, "feed");
      latest.current.setFeedCardId(null);
      expectNoCards();
    },
    [expectNoCards, store],
  );

  const step = useCallback((direction: 1 | -1) => {
    const list = listRef.current;
    const card = list ? cardInView(list) : undefined;
    if (!list || !card) return;
    quiet.current = false;
    follow.current = 0;
    list.scrollBy({ left: direction * (card.offsetWidth + 8), behavior: reducedMotion() ? "auto" : "smooth" });
  }, []);

  return {
    listRef,
    rowHandlers: { onScroll, onScrollEnd, onTouchStart, onTouchEnd, onTouchCancel: onTouchEnd },
    step,
  };
}
