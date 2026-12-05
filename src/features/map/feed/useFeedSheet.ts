import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useWindowDimensions } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { Easing, runOnJS, useSharedValue, withClamp, withSpring, withTiming, type SharedValue } from "react-native-reanimated";

import { playHaptic } from "../../../lib/haptics";
import { bsEasing, useMotion } from "../../../ui/motion/motion";
import { sheetFlingMotion } from "../../../ui/tokens/sheetFlingMotion";
import type { TrackEvent } from "../session/useMapSession";
import { isFling, rubberBand, rubberBandInverse, settleCurveY1, settleDurationMs, BS_EASE_X1 } from "./sheetSettleMath";
import { FEED_LEVELS, phoneFeedStops, settleSheetLevel, type FeedLevel } from "./sheetStops";

const FLING_SPRING = { ...sheetFlingMotion.spring };
// A throw released next to its stop would start faster than any spring can
// show: at most this many whole distances per second.
const MAX_SPEED = 40;

type Stops = Record<FeedLevel, number>;

// The sheet on its way from `from` to the stop `to`, on the UI thread. A throw
// (docs/UI_GUIDELINES.md "Motion and feedback") rides a spring from the
// finger's speed and passes a stop it can go under by 12px at most, once; at
// its full height it stops without passing. Anything else eases on --bs-ease
// in 180 to 260ms, from the finger's speed when there is one.
export function settleTo(from: number, to: number, velocity: number, stops: Stops) {
  "worklet";
  const distance = to - from;
  if (isFling(distance, velocity)) {
    const pass = to < stops.full ? sheetFlingMotion.passMaxPx : 0;
    const speed = Math.sign(velocity) * Math.min(Math.abs(velocity), MAX_SPEED * Math.abs(distance));
    const limit = distance > 0 ? { max: to + pass } : { min: to - pass };
    return withClamp(limit, withSpring(to, { ...FLING_SPRING, velocity: speed }));
  }
  const ms = settleDurationMs(distance, stops.full - stops.peek);
  return withTiming(to, { duration: ms, easing: Easing.bezier(BS_EASE_X1, settleCurveY1(distance, velocity, ms), 0, 1) });
}

// The row of the search and account buttons over the list: the list's own top
// row starts under the status bar and is this tall.
export const LIST_TOP_ROW = 56;

export type FeedSheetInput = {
  bottomUiInset: number;
  topUiInset: number;
  track: TrackEvent;
  windowHeight: number;
};

export type FeedSheet = {
  feedSheetLevel: FeedLevel;
  // How much of the sheet's surface shows, on the UI thread. The sheet, the
  // map buttons and the card row follow it by transform only.
  feedShown: SharedValue<number>;
  feedStops: Record<FeedLevel, number>;
  // The surface height of the current stop, for layout that waits for a stop.
  feedSheetHeight: number;
  listTopHeight: number;
  // One pan per GestureDetector: the handle line and the list's top row.
  makeFeedDrag: () => ReturnType<typeof Gesture.Pan>;
  snapFeedSheet: (level: FeedLevel) => void;
};

// The phone's two states (docs/UI_GUIDELINES.md, "Phone"): the map with the
// card row, or the list over the whole screen. Nothing commits to React while
// a finger drags; the stop is chosen on release from the height and speed.
export function useFeedSheet({ bottomUiInset, topUiInset, track, windowHeight }: FeedSheetInput): FeedSheet {
  const { reduced } = useMotion();
  const { fontScale } = useWindowDimensions();
  const listTopHeight = topUiInset + LIST_TOP_ROW;
  const feedStops = useMemo(() => {
    const stops = phoneFeedStops(windowHeight, bottomUiInset, fontScale);
    return { peek: stops.peek, full: Math.max(stops.peek, stops.full - listTopHeight) };
  }, [bottomUiInset, fontScale, listTopHeight, windowHeight]);
  const [feedSheetLevel, setFeedSheetLevel] = useState<FeedLevel>("peek");
  const feedShown = useSharedValue(feedStops.peek);
  // The stop the sheet rests on or is heading to.
  const feedTarget = useSharedValue(feedStops.peek);
  // Where the finger holds the sheet: its height, or under the lowest stop
  // the finger's own distance, which the sheet follows only in part.
  const dragStart = useSharedValue(0);
  const levelRef = useRef(feedSheetLevel);
  levelRef.current = feedSheetLevel;

  const commitLevel = useCallback(
    (level: FeedLevel) => {
      if (level === levelRef.current) return;
      playHaptic("sheetStop");
      track("feed_sheet_changed", { from: levelRef.current, to: level });
      setFeedSheetLevel(level);
    },
    [track],
  );

  const snapFeedSheet = useCallback(
    (level: FeedLevel) => {
      const to = feedStops[level];
      const ms = settleDurationMs(to - feedShown.value, feedStops.full - feedStops.peek);
      feedTarget.value = to;
      feedShown.value = reduced ? to : withTiming(to, { duration: ms, easing: bsEasing });
      if (level === levelRef.current) return;
      track("feed_sheet_changed", { from: levelRef.current, to: level });
      setFeedSheetLevel(level);
    },
    [feedShown, feedStops, feedTarget, reduced, track],
  );

  // Between its stops the sheet is under the finger. Past the lowest one it
  // gives less and less and comes back when let go; it never goes over its
  // full height. A gesture the system takes (a back swipe) slides it back to
  // the stop it left.
  const makeFeedDrag = useCallback(
    () =>
      Gesture.Pan()
        .activeOffsetY([-8, 8])
        .failOffsetX([-24, 24])
        .onBegin(() => {
          const shown = feedShown.value;
          dragStart.value = shown < feedStops.peek ? feedStops.peek - rubberBandInverse(feedStops.peek - shown) : shown;
        })
        .onUpdate((event) => {
          const at = dragStart.value - event.translationY;
          feedShown.value = at < feedStops.peek ? feedStops.peek - rubberBand(feedStops.peek - at) : Math.min(feedStops.full, at);
        })
        .onEnd((event, success) => {
          const from = feedShown.value;
          if (!success) {
            const back = feedTarget.value;
            feedShown.value = reduced ? back : settleTo(from, back, 0, feedStops);
            return;
          }
          const level = settleSheetLevel(from, event.velocityY, feedStops, FEED_LEVELS);
          const to = feedStops[level];
          feedTarget.value = to;
          feedShown.value = reduced ? to : settleTo(from, to, -event.velocityY, feedStops);
          runOnJS(commitLevel)(level);
        }),
    [commitLevel, dragStart, feedShown, feedStops, feedTarget, reduced],
  );

  // From this render's stops: a turned phone puts the sheet on its new
  // height before the frame is drawn.
  useLayoutEffect(() => {
    const to = feedStops[levelRef.current];
    feedTarget.value = to;
    feedShown.value = to;
  }, [feedShown, feedStops, feedTarget]);

  return {
    feedSheetLevel,
    feedShown,
    feedStops,
    feedSheetHeight: feedStops[feedSheetLevel],
    listTopHeight,
    makeFeedDrag,
    snapFeedSheet,
  };
}
