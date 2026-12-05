import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";

import { bsEasing, useMotion } from "../../../ui/motion/motion";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { duration } from "../../../ui/tokens/webTokens";

// A quick load never shows it.
const SHOW_AFTER_MS = 400;
const SWEEP_MS = 1200;
const BAR = 0.3;

// A thin line on the list's top border while a slow load runs behind the list
// (webapp FeedProgress.tsx). It sits in the rows layer, which carries the border.
export function FeedProgress({ active, width }: { active: boolean; width: number }) {
  const { colors } = useUiTheme();
  const { reduced } = useMotion();
  const [visible, setVisible] = useState(false);
  const sweep = useSharedValue(0);
  const shown = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [active]);

  useEffect(() => {
    shown.value = withTiming(visible ? 1 : 0, { duration: duration.fast, easing: bsEasing });
    if (!visible || reduced) {
      cancelAnimation(sweep);
      sweep.value = 0;
      return;
    }
    sweep.value = 0;
    sweep.value = withRepeat(withTiming(1, { duration: SWEEP_MS, easing: bsEasing }), -1, false);
    return () => cancelAnimation(sweep);
  }, [reduced, shown, sweep, visible]);

  const lineStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const barStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -width * BAR + sweep.value * width * (1 + BAR) }],
  }));

  return (
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[styles.line, lineStyle]}>
      {reduced ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.accent, opacity: 0.5 }]} />
      ) : (
        <Animated.View style={[styles.bar, { width: width * BAR, backgroundColor: colors.accent }, barStyle]} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  line: { position: "absolute", left: 0, right: 0, top: -2, height: 2, overflow: "hidden", zIndex: 1 },
  bar: { position: "absolute", top: 0, bottom: 0, left: 0 },
});
