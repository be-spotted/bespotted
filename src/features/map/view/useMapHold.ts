import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Gesture } from "react-native-gesture-handler";
import { cancelAnimation, Easing, runOnJS, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";

import { playHaptic } from "../../../lib/haptics";
import { bsEasing, useMotion } from "../../../ui/motion/motion";
import { mapHoldMotion } from "../../../ui/tokens/mapHoldMotion";
import type { MapHoldValues } from "./MapHoldMarker";

const GROW = Easing.bezier(0.33, 1, 0.68, 1);

export type MapHoldInput = {
  // The add button's rule: a guest cannot post, and nothing covers the map.
  enabled: boolean;
  // The composer's own pin is on the map: the one the hold grew gives way.
  placing: boolean;
  // Nothing of the map's own is under the finger: a pin, a square, a name or
  // a note keeps its tap.
  freeAt: (point: [number, number]) => Promise<boolean>;
  unproject: (point: [number, number]) => Promise<[number, number] | null>;
  onHold: (coordinate: [number, number]) => void;
};

type Hold = { id: number; point: [number, number]; coordinate: Promise<[number, number] | null> };

// Whether the place under the finger is free: not known yet, free, or taken.
const UNKNOWN = 0;
const FREE = 1;
const TAKEN = -1;

// A finger held still on the bare map starts a new post there
// (webapp useMapHold.ts, docs/UI_GUIDELINES.md "Map language"). The press
// is a long press of the gesture handler: until it fires, the map keeps the
// finger, so a tap, a pan, a pinch and a zoom work as before; once it fires
// the map lets go and the pin is the finger's. Everything that moves runs on
// the UI thread; the JS side only checks the place and starts the post.
export function useMapHold({ enabled, placing, freeAt, unproject, onHold }: MapHoldInput) {
  const { reduced } = useMotion();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const grow = useSharedValue(0);
  const settle = useSharedValue(1);
  const ring = useSharedValue(0);
  const ringShown = useSharedValue(0);
  const place = useSharedValue(UNKNOWN);
  const ready = useSharedValue(0);
  const values = useMemo<MapHoldValues>(() => ({ x, y, grow, settle, ring, ringShown }), [grow, ring, ringShown, settle, x, y]);

  const latest = useRef({ freeAt, unproject, onHold });
  latest.current = { freeAt, unproject, onHold };
  const hold = useRef<Hold | null>(null);
  const count = useRef(0);
  const quietUntil = useRef(-Infinity);
  const handOver = useRef<ReturnType<typeof setTimeout> | null>(null);

  const goBack = useCallback(() => {
    "worklet";
    ringShown.value = 0;
    cancelAnimation(ring);
    cancelAnimation(settle);
    settle.value = 1;
    grow.value = reduced ? 0 : withTiming(0, { duration: mapHoldMotion.backMs, easing: bsEasing });
  }, [grow, reduced, ring, ringShown, settle]);

  const begin = useCallback(
    (px: number, py: number) => {
      const id = ++count.current;
      const point: [number, number] = [px, py];
      const coordinate = latest.current.unproject(point).catch(() => null);
      hold.current = { id, point, coordinate };
      void latest.current
        .freeAt(point)
        .catch(() => false)
        .then((free) => {
          if (hold.current?.id !== id) return;
          place.value = free ? FREE : TAKEN;
          if (free) return;
          hold.current = null;
          cancelAnimation(grow);
          cancelAnimation(ring);
          grow.value = 0;
          ringShown.value = 0;
        });
    },
    [grow, place, ring, ringShown],
  );

  const end = useCallback(() => {
    hold.current = null;
  }, []);

  const done = useCallback(() => playHaptic("hold"), []);

  const start = useCallback(async () => {
    const current = hold.current;
    hold.current = null;
    if (!current) return;
    quietUntil.current = Date.now() + mapHoldMotion.quietMs;
    const coordinate = await current.coordinate;
    if (!coordinate) {
      goBack();
      return;
    }
    if (handOver.current) clearTimeout(handOver.current);
    // The start may be refused (publishing paused): then the pin goes back.
    handOver.current = setTimeout(() => {
      handOver.current = null;
      goBack();
    }, mapHoldMotion.handOverMs);
    latest.current.onHold(coordinate);
  }, [goBack]);

  // In the commit that puts the composer's pin on the map, so no frame has
  // both or neither.
  useLayoutEffect(() => {
    if (!placing) return;
    if (handOver.current) clearTimeout(handOver.current);
    handOver.current = null;
    cancelAnimation(grow);
    grow.value = 0;
  }, [grow, placing]);
  useEffect(
    () => () => {
      if (handOver.current) clearTimeout(handOver.current);
    },
    [],
  );

  const gesture = useMemo(() => {
    const { waitMs, holdMs, slopPx, settle: answer } = mapHoldMotion;
    return Gesture.LongPress()
      .enabled(enabled)
      .minDuration(waitMs + holdMs)
      .maxDistance(slopPx)
      .onBegin((event) => {
        x.value = event.x;
        y.value = event.y;
        place.value = UNKNOWN;
        ready.value = 0;
        cancelAnimation(settle);
        settle.value = 1;
        grow.value = 0;
        ring.value = reduced ? 1 : 0;
        ringShown.value = withDelay(waitMs, withTiming(1, { duration: 0 }));
        grow.value = withDelay(waitMs, withTiming(1, { duration: reduced ? 0 : holdMs, easing: GROW }));
        if (!reduced) ring.value = withDelay(waitMs, withTiming(1, { duration: holdMs, easing: Easing.linear }));
        runOnJS(begin)(event.x, event.y);
      })
      .onTouchesDown((event, manager) => {
        // A second finger is a pinch.
        if (event.numberOfTouches > 1) manager.fail();
      })
      .onTouchesMove((_event, manager) => {
        if (place.value === TAKEN) manager.fail();
      })
      .onStart(() => {
        if (place.value !== FREE) return;
        ready.value = 1;
        ringShown.value = 0;
        grow.value = 1;
        if (!reduced) {
          settle.value = answer.fromScale;
          settle.value = withSpring(1, answer.spring);
        }
        runOnJS(done)();
      })
      .onFinalize((_event, success) => {
        if (success && ready.value === 1) {
          ready.value = 0;
          runOnJS(start)();
          return;
        }
        goBack();
        runOnJS(end)();
      });
  }, [begin, done, enabled, end, goBack, grow, place, ready, reduced, ring, ringShown, settle, start, x, y]);

  // The finger coming up after a hold is not a tap on the map.
  const justHeld = useCallback(() => Date.now() < quietUntil.current, []);
  return { gesture, justHeld, values };
}
