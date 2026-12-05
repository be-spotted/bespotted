import { useEffect, useReducer, useRef, useState } from "react";
import { runOnJS, useAnimatedReaction, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { cancelIdleCallback, requestIdleCallback } from "../../../lib/idleCallback";

const BUILD_AFTER_MS = 1000;
const UNCOVER_MS = 150;

// The list's rows under the cards are not seen in the map state. A switch or
// a load there leaves them as they were; they follow once the screen is idle
// after it, and at once when the list starts to show (a drag or the button).
// `stale` is 1 while the rows are older than the list: they are not drawn
// and the cards stay over them, then fade as they would have.
export function useCoveredList<T>(ctx: T, covered: boolean, feedShown: SharedValue<number>, peek: number) {
  const [opening, setOpening] = useState(false);
  const [, build] = useReducer((count: number) => count + 1, 0);
  const built = useRef(ctx);
  const latest = useRef(ctx);
  latest.current = ctx;
  if (!covered || opening) built.current = ctx;
  const held = built.current;
  const isStale = held !== ctx;
  const stale = useSharedValue(0);

  useAnimatedReaction(
    () => feedShown.value > peek + 0.5,
    (up, was) => {
      if (up === was) return;
      if (up) runOnJS(setOpening)(true);
      else runOnJS(setOpening)(false);
    },
    [peek],
  );

  useEffect(() => {
    if (!isStale) {
      if (stale.value > 0) stale.value = feedShown.value > peek ? withTiming(0, { duration: UNCOVER_MS }) : 0;
      return;
    }
    stale.value = 1;
    let idle: number | null = null;
    const timer = setTimeout(() => {
      idle = requestIdleCallback(() => {
        built.current = latest.current;
        build();
      });
    }, BUILD_AFTER_MS);
    return () => {
      clearTimeout(timer);
      if (idle !== null) cancelIdleCallback(idle);
    };
  }, [feedShown, held, ctx, isStale, peek, stale]);

  return { listCtx: held, stale };
}
