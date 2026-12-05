import { useMemo, useRef } from "react";
import type { GestureResponderEvent } from "react-native";
import {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { pressMotion } from "../tokens/pressMotion";
import { bsEasing, useMotion } from "./motion";

const SPRING = { ...pressMotion.spring };
const DOWN = { duration: pressMotion.inMs, easing: bsEasing };

export type PressScaleHandlers = {
  onPressIn: () => void;
  onPressOut: () => void;
  onTouchStart: (event: GestureResponderEvent) => void;
  onTouchMove: (event: GestureResponderEvent) => void;
};

// The press of docs/UI_GUIDELINES.md "Motion and feedback" for a control that
// reads as an object: it gives way to 96% under the finger and comes back on
// the spring, past its size by about 1%, once. The finger waits 60ms first and
// a move past 6px calls it off, so a scroll that starts on it does not make it
// flinch; a tap shorter than that still gets the whole answer, as a pulse when
// the tap lands. All of it runs on the UI thread; the handlers only start it.
// webapp/src/lib/pressFeedback.ts, numbers in src/ui/tokens/pressMotion.ts.
export function usePressScale() {
  const { reduced } = useMotion();
  const scale = useSharedValue(1);
  const press = useRef({ at: 0, x: 0, y: 0, off: false, quick: false });

  const handlers = useMemo<PressScaleHandlers & { onPress: () => void }>(
    () => ({
      onTouchStart: (event) => {
        press.current = { at: Date.now(), x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, off: false, quick: false };
      },
      onTouchMove: (event) => {
        const current = press.current;
        if (current.off || Date.now() - current.at > pressMotion.touchDelayMs) return;
        const moved = Math.hypot(event.nativeEvent.pageX - current.x, event.nativeEvent.pageY - current.y);
        if (moved <= pressMotion.touchSlopPx) return;
        current.off = true;
        cancelAnimation(scale);
        scale.value = 1;
      },
      onPressIn: () => {
        if (reduced || press.current.off) return;
        const waited = Date.now() - press.current.at;
        const delay = Math.max(0, pressMotion.touchDelayMs - waited);
        scale.value = withDelay(delay, withTiming(pressMotion.scale, DOWN));
      },
      onPressOut: () => {
        if (reduced) return;
        const current = press.current;
        if (!current.off && Date.now() - current.at < pressMotion.touchDelayMs) {
          cancelAnimation(scale);
          scale.value = 1;
          current.quick = true;
          return;
        }
        scale.value = withSpring(1, SPRING);
      },
      // A tap that ended before the delay: the whole answer, as it lands.
      onPress: () => {
        const current = press.current;
        if (reduced || !current.quick) return;
        current.quick = false;
        scale.value = withSequence(withTiming(pressMotion.scale, DOWN), withSpring(1, SPRING));
      },
    }),
    [reduced, scale],
  );

  return { scale, handlers };
}

export function usePressScaleStyle(scale: SharedValue<number>) {
  return useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
}

type PressHandlers = { onPressIn?: () => void; onPressOut?: () => void };

// The press scale beside a control's own press handlers (its tint, a
// preload), and its onPress wrapped so a quick tap still pulses.
export function withPressScale<Handlers extends PressHandlers>(
  own: Handlers,
  scale: ReturnType<typeof usePressScale>["handlers"],
  onPress: ((event: GestureResponderEvent) => void) | undefined,
) {
  return {
    ...own,
    onTouchStart: scale.onTouchStart,
    onTouchMove: scale.onTouchMove,
    onPressIn: () => {
      own.onPressIn?.();
      scale.onPressIn();
    },
    onPressOut: () => {
      own.onPressOut?.();
      scale.onPressOut();
    },
    onPress: onPress
      ? (event: GestureResponderEvent) => {
          scale.onPress();
          onPress(event);
        }
      : undefined,
  };
}
