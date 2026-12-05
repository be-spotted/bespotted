import { useEffect, useState } from "react";
import { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { ease } from "../tokens/webTokens";
import { useMotion } from "./motion";

// CSS `ease-out`, the curve of the web's sheet-in keyframes.
export const CSS_EASE_OUT = [0, 0, 0.58, 1] as const;

// Past the entry's own time the view takes its final look as a plain style,
// so it settles even when the animation's last frames never land: a post
// opened while the share sheet covered the app stayed at half opacity and
// 24dp low (device test 2 G08).
const SETTLE_GRACE_MS = 80;
const SETTLED = { opacity: 1, transform: [{ translateY: 0 }] };

// An entry on mount, or each time `shown` turns true for a view kept mounted
// (opacity and a short rise), transforms only so it never shifts layout.
// Nothing moves with reduced motion.
export function useEnter({
  ms,
  rise = 0,
  fromOpacity = 0,
  curve = ease,
  shown = true,
}: {
  ms: number;
  rise?: number;
  fromOpacity?: number;
  curve?: readonly [number, number, number, number];
  shown?: boolean;
}) {
  const { reduced } = useMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  const [settled, setSettled] = useState(reduced);
  useEffect(() => {
    if (!shown) {
      progress.value = 0;
      setSettled(false);
      return;
    }
    if (reduced) {
      progress.value = 1;
      setSettled(true);
      return;
    }
    progress.value = withTiming(1, { duration: ms, easing: Easing.bezier(curve[0], curve[1], curve[2], curve[3]) });
    const timer = setTimeout(() => {
      progress.value = 1;
      setSettled(true);
    }, ms + SETTLE_GRACE_MS);
    return () => clearTimeout(timer);
  }, [curve, ms, progress, reduced, shown]);
  const entering = useAnimatedStyle(() => ({
    opacity: fromOpacity + (1 - fromOpacity) * progress.value,
    transform: [{ translateY: (1 - progress.value) * rise }],
  }));
  return settled ? SETTLED : entering;
}
