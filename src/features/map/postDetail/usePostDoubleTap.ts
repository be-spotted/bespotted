import { useCallback, useEffect, useRef, useState } from "react";
import type { GestureResponderEvent } from "react-native";

import type { SpotWithMetrics } from "../../../app/types";
import { DOUBLE_TAP_MS, forgetTap, isSecondTap, rememberTap, type TapOrigin } from "../../spots/postDoubleTap";

export type LikeBurst = { key: number; x: number; y: number; liked: boolean };

const tapOf = (event: GestureResponderEvent) => ({ at: Date.now(), x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });

// webapp/src/features/spots/usePostDoubleTap.ts: a double tap on the open
// post's text or photo thanks for it, like the heart button (a guest gets its
// sign-in prompt, your own post has no heart). The second tap of one begun on
// a feed row counts too, since the row opened this post under the finger. A
// tap on the photo waits out the double tap before it opens the viewer.
export function usePostDoubleTap({
  spot,
  readOnlyGuest,
  onThank,
  onOpenPhoto,
}: {
  spot: SpotWithMetrics | null;
  readOnlyGuest: boolean;
  onThank: (spot: SpotWithMetrics) => void;
  onOpenPhoto: (index: number) => void;
}) {
  const [burst, setBurst] = useState<LikeBurst | null>(null);
  const photoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const spotId = spot?.id;
  useEffect(() => () => clearTimeout(photoTimer.current), [spotId]);
  const clearBurst = useCallback(() => setBurst(null), []);

  // True when this tap was the second of a double tap.
  const tap = (event: GestureResponderEvent, accept: readonly TapOrigin[]) => {
    if (!spot) return false;
    const point = tapOf(event);
    if (!isSecondTap(spot.id, point, accept)) {
      rememberTap(spot.id, "post", point);
      return false;
    }
    forgetTap();
    clearTimeout(photoTimer.current);
    if (spot.mine) return true;
    if (!readOnlyGuest) setBurst({ key: point.at, x: point.x, y: point.y, liked: !spot.liked });
    onThank(spot);
    return true;
  };

  return {
    burst,
    clearBurst,
    onPostPress: (event: GestureResponderEvent) => void tap(event, ["row", "post"]),
    onPhotoPress: (event: GestureResponderEvent, index: number) => {
      if (tap(event, ["row", "post"])) return;
      clearTimeout(photoTimer.current);
      photoTimer.current = setTimeout(() => onOpenPhoto(index), DOUBLE_TAP_MS);
    },
  };
}
