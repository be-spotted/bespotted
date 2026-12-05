import { useRef } from "react";
import type { GestureResponderEvent } from "react-native";

import { LONG_PRESS_MS, nextTap, type Tap } from "./bubbleTaps";

// Touch gestures on a chat bubble, as on the web: a long press opens the
// reaction menu, a double tap gives the heart.
export function useBubbleGestures({
  enabled,
  onLongPress,
  onDoubleTap,
}: {
  enabled: boolean;
  onLongPress: () => void;
  onDoubleTap: () => void;
}) {
  const lastTap = useRef<Tap | null>(null);
  if (!enabled) return null;
  return {
    delayLongPress: LONG_PRESS_MS,
    onLongPress: () => {
      lastTap.current = null;
      onLongPress();
    },
    onPress: (event: GestureResponderEvent) => {
      const tap = { at: Date.now(), x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
      const result = nextTap(lastTap.current, tap);
      lastTap.current = result.remember;
      if (result.double) onDoubleTap();
    },
  };
}
