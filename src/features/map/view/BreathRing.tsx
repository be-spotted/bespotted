import React, { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated";

import { pinBreathMotion } from "../../../ui/tokens/pinBreathMotion";
import { SPOT_PIN, SPOT_PIN_COLORS } from "../spotPin";
import { SPOT_PIN_SCALE } from "../spotPinFeatures";

// The ring's own box, as the web's .pin-breath: the pin's disk.
export const BREATH_DISK = SPOT_PIN.DISK * 2 * SPOT_PIN_SCALE;
// Room for the ring at its widest, so the marker view never clips it.
export const BREATH_ROOM = Math.ceil(BREATH_DISK * pinBreathMotion.toScale + pinBreathMotion.widthPx * 2 + 2);

// The web's `ease-in-out ... infinite alternate` (mapPreviews.css pin-breath).
const IN_OUT = Easing.bezier(0.42, 0, 0.58, 1);

// One breath for every ring on the map, so all are in step. It runs only
// while a ring is shown.
export function useBreath(active: boolean): SharedValue<number> {
  const breath = useSharedValue(0);
  useEffect(() => {
    if (!active) return;
    breath.value = 0;
    breath.value = withRepeat(withTiming(1, { duration: pinBreathMotion.halfMs, easing: IN_OUT }), -1, true);
    return () => cancelAnimation(breath);
  }, [active, breath]);
  return breath;
}

// A thin ring in the meetup colour around a running meetup's disk that swells
// and settles (docs/UI_GUIDELINES.md "Motion and feedback"), centred in its
// parent. Transform and opacity only, on the UI thread.
export function BreathRing({ breath }: { breath: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const { fromScale, toScale, restOpacity, peakOpacity } = pinBreathMotion;
    return {
      opacity: restOpacity + (peakOpacity - restOpacity) * breath.value,
      transform: [{ scale: fromScale + (toScale - fromScale) * breath.value }],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.ring, style]} />;
}

const styles = StyleSheet.create({
  ring: {
    width: BREATH_DISK,
    height: BREATH_DISK,
    borderRadius: BREATH_DISK / 2,
    borderWidth: pinBreathMotion.widthPx,
    borderColor: SPOT_PIN_COLORS.meetup,
  },
});
