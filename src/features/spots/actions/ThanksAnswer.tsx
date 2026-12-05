import React, { useEffect } from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from "react-native-reanimated";

import { Icon } from "../../../ui/controls/Icon";
import { bsEasing } from "../../../ui/motion/motion";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { thanksMotion } from "../../../ui/tokens/thanksMotion";

const { fromScale, spring, settleMs, sparks } = thanksMotion;
const SPRING = { ...spring };

// A quarter step off, so no spark flies straight up, down or sideways.
export const sparkAngle = (index: number) => ((index + 0.25) / sparks.count) * Math.PI * 2;

function Spark({ index, flight, color }: { index: number; flight: SharedValue<number>; color: string }) {
  const angle = sparkAngle(index);
  const style = useAnimatedStyle(() => {
    const distance = sparks.fromPx + (sparks.toPx - sparks.fromPx) * flight.value;
    return {
      opacity: 1 - flight.value,
      transform: [{ translateX: Math.cos(angle) * distance }, { translateY: Math.sin(angle) * distance }],
    };
  });
  return (
    <Animated.View
      style={[
        { position: "absolute", width: sparks.sizePx, height: sparks.sizePx, borderRadius: sparks.sizePx / 2, backgroundColor: color },
        style,
      ]}
    />
  );
}

// The answer to a thanks the person just gave (webapp playThanks.ts): the
// heart comes in from 60% on a spring, past its size by about 6% once, and six
// sparks leave it evenly and fade. Mounted only while it plays, in place of
// the button's own heart; the caller skips it with reduced motion.
export function ThanksAnswer({ size, onDone }: { size: number; onDone: () => void }) {
  const { colors } = useUiTheme();
  const scale = useSharedValue<number>(fromScale);
  const flight = useSharedValue(0);

  useEffect(() => {
    scale.value = withSpring(1, SPRING);
    flight.value = withTiming(1, { duration: sparks.ms, easing: bsEasing });
    const timer = setTimeout(onDone, settleMs);
    return () => clearTimeout(timer);
  }, [flight, onDone, scale]);

  const heart = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <View pointerEvents="none" style={{ alignItems: "center", justifyContent: "center" }}>
      {Array.from({ length: sparks.count }, (_, index) => (
        <Spark key={index} index={index} flight={flight} color={colors.like} />
      ))}
      <Animated.View style={heart}>
        <Icon name="heart" size={size} color={colors.like} />
      </Animated.View>
    </View>
  );
}
