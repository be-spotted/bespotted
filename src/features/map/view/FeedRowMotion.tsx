import React from "react";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import type { FeedRowPhase } from "../feed/feedRows";
import { bsEasing } from "../../../ui/motion/motion";
import { duration } from "../../../ui/tokens/webTokens";

const FADE = { duration: duration.base, easing: bsEasing };

type FeedRowMotionProps = {
  id: string;
  phase: FeedRowPhase;
  // New in the list's last change: it fades in as it mounts.
  enters: boolean;
  onGone: (id: string) => void;
  children: React.ReactNode;
};

// A list row's fade on the UI thread: in when it is new, out when it left
// the list, after which the list drops it.
export function FeedRowMotion({ id, phase, enters, onGone, children }: FeedRowMotionProps) {
  const opacity = useSharedValue(enters ? 0 : 1);
  const faded = React.useRef(enters);
  React.useEffect(() => {
    if (phase === "leaving") {
      faded.current = true;
      opacity.value = withTiming(0, FADE, (finished) => {
        if (finished) runOnJS(onGone)(id);
      });
    } else if (faded.current) {
      faded.current = false;
      opacity.value = withTiming(1, FADE);
    }
  }, [id, onGone, opacity, phase]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View pointerEvents={phase === "leaving" ? "none" : "auto"} style={style}>
      {children}
    </Animated.View>
  );
}
