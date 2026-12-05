import { useMemo } from "react";
import { Easing, useReducedMotion, withTiming } from "react-native-reanimated";

import { duration, ease } from "../tokens/webTokens";

export const bsEasing = Easing.bezier(ease[0], ease[1], ease[2], ease[3]);

// A token timing, or none at all when the system asks for reduced motion.
export function useMotion() {
  const reduced = useReducedMotion();
  return useMemo(
    () => ({
      reduced,
      timing: (to: number, ms: number = duration.fast) =>
        reduced ? to : withTiming(to, { duration: ms, easing: bsEasing }),
    }),
    [reduced],
  );
}
