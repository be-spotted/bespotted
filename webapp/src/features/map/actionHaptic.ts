import type { HapticKind } from "@shared/lib/hapticFeedback";

import { playHaptic } from "../../lib/haptics";
import { pinLanding, type PinLanding } from "@shared/features/map/pinLanding";

// A post whose pin lands is felt when the pin touches the map
// (playPinLanding.ts), not when the server answers. The landing is marked
// right after the event, in the same task, so the choice waits for its end.
export function createActionHaptic(play: (kind: HapticKind) => void, landing: Pick<PinLanding, "held">) {
  return (kind: HapticKind): void => {
    if (kind !== "publish") play(kind);
    else queueMicrotask(() => {
      if (!landing.held()) play(kind);
    });
  };
}

export const playActionHaptic = createActionHaptic(playHaptic, pinLanding);
