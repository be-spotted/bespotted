import React, { useEffect } from "react";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { Icon } from "../../../ui/controls/Icon";
import { bsEasing, useMotion } from "../../../ui/motion/motion";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { duration } from "../../../ui/tokens/webTokens";
import type { LikeBurst } from "./usePostDoubleTap";

// posts.css .like-burst: a 40px heart where the finger was, filled for a
// thanks and an outline when it is taken back. It fades in, rises 12px and
// fades out over twice the slow duration; with reduced motion it is not shown.
const SIZE = 40;
const RISE = 12;

export function PostLikeBurst({ burst, onDone }: { burst: LikeBurst; onDone: () => void }) {
  const { colors } = useUiTheme();
  const { reduced } = useMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      onDone();
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: duration.slow * 2, easing: bsEasing }, (finished) => {
      if (finished) runOnJS(onDone)();
    });
  }, [burst.key, onDone, progress, reduced]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value < 0.25 ? progress.value / 0.25 : 1 - (progress.value - 0.25) / 0.75,
    transform: [{ translateY: -RISE * progress.value }],
  }));

  if (reduced) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ position: "absolute", left: burst.x - SIZE / 2, top: burst.y - SIZE / 2, width: SIZE, height: SIZE }, style]}
    >
      <Icon name={burst.liked ? "heart" : "heart-outline"} size={SIZE} color={colors.like} />
    </Animated.View>
  );
}
