import { useEffect, useState } from "react";
import { Easing, runOnJS, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";

import { playHaptic } from "../../../lib/haptics";
import { bsEasing } from "../../../ui/motion/motion";
import { pinLandMotion } from "../../../ui/tokens/pinLandMotion";
import { pinLanding } from "../pinLanding";

const FALL = Easing.bezier(0.5, 0, 1, 0.6);
const feelTouch = () => playHaptic("publish");

// How long the landing plays, after which the map may draw the pin again
// (webapp playPinLanding.ts).
const { dropMs, ringMs, ripple, settleMs, squashMs } = pinLandMotion;
export const PIN_LANDING_MS = Math.max(dropMs + squashMs + settleMs, dropMs + ringMs, dropMs + ripple.ms);

// The pin of a post just published falls onto its place at its open size,
// gives way at its tip once and settles on the spring, with a ring spreading
// on the map under it and the publish tick as it touches the map
// (docs/UI_GUIDELINES.md "Motion and feedback"). All on the UI thread. The
// web also draws the pin's time ring in; the app's pin is a fixed picture
// with its ring, so the ring is there from the start.
export function usePinLanding(id: string, reduced: boolean) {
  // Read, not taken, while rendering: the first frame is already empty.
  const [waiting] = useState(() => !reduced && pinLanding.waiting(id));
  const fall = useSharedValue(0);
  const squashX = useSharedValue(1);
  const squashY = useSharedValue(1);
  const alpha = useSharedValue(waiting ? 0 : 1);
  const wave = useSharedValue(0);
  useEffect(() => {
    if (reduced || !pinLanding.take(id)) {
      alpha.value = 1;
      return;
    }
    const { dropPx, fadeMs, squash, spring } = pinLandMotion;
    fall.value = -dropPx;
    fall.value = withTiming(0, { duration: dropMs, easing: FALL }, (finished) => {
      if (finished) runOnJS(feelTouch)();
    });
    alpha.value = 0;
    alpha.value = withTiming(1, { duration: fadeMs, easing: Easing.linear });
    squashX.value = withDelay(dropMs, withSequence(withTiming(squash.x, { duration: squashMs, easing: bsEasing }), withSpring(1, spring)));
    squashY.value = withDelay(dropMs, withSequence(withTiming(squash.y, { duration: squashMs, easing: bsEasing }), withSpring(1, spring)));
    wave.value = withDelay(dropMs, withTiming(1, { duration: ripple.ms, easing: bsEasing }));
    const timer = setTimeout(() => pinLanding.end(id), PIN_LANDING_MS);
    return () => {
      clearTimeout(timer);
      pinLanding.end(id);
    };
  }, [alpha, fall, id, reduced, squashX, squashY, wave]);
  return { fall, squashX, squashY, alpha, wave, lands: waiting };
}
