import { useCallback } from "react";

import type { SpotWithMetrics } from "../../../app/types";
import { useMotion } from "../../../ui/motion/motion";
import { pinLanding } from "../pinLanding";

// A new post lands on the map (usePinLanding). The map is the whole view on a
// phone, so the post is shown there with its card, the same way as "Pokaż na
// mapie", instead of opened (webapp useComposerController.ts showPublished).
export function usePublishedLanding(showOnMap: (spot: SpotWithMetrics) => void) {
  const { reduced } = useMotion();
  return useCallback(
    (spot: SpotWithMetrics) => {
      if (!reduced) pinLanding.mark(spot.id);
      showOnMap(spot);
    },
    [reduced, showOnMap],
  );
}
