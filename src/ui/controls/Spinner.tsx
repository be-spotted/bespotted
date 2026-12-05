import React, { useEffect } from "react";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";

import { useUiTheme } from "../theme/UiTheme";

const TURN_MS = 900;

// webapp .loading-spinner: a 2px ring with one coloured quarter, one turn in
// 0.9s. A loader is the one looping motion the guidelines allow.
export function Spinner({ size = 24, color, label }: { size?: number; color?: string; label?: string }) {
  const { colors } = useUiTheme();
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.value = withRepeat(withTiming(1, { duration: TURN_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(turn);
  }, [turn]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }));
  return (
    <Animated.View
      accessibilityRole={label ? "progressbar" : undefined}
      accessibilityLabel={label}
      accessible={!!label}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: colors.border,
          borderTopColor: color ?? colors.accent,
        },
        spin,
      ]}
    />
  );
}
