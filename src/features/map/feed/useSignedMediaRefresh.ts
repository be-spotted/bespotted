import { useEffect, useRef } from "react";

import type { Spot } from "../../../app/types";
import { SPOT_PAGE_SIZE } from "../../../lib/configConstants";
import { mediaRefreshDueAt } from "../../../lib/mediaUrl";

// A minute ahead, so pictures that mount while the reload runs still load.
const LEAD_MS = 60_000;
const MIN_GAP_MS = 60_000;

type SignedMediaRefreshInput = {
  demo: boolean;
  // A quiet load answers false when it gave way to a load the user started.
  loadSpots: (append?: boolean, showLoading?: boolean, quiet?: boolean) => Promise<boolean | void>;
  spots: Spot[];
};

// Whether the screen is out of sight, and a call when it comes back. Read
// once per mount, so keep it a module constant.
export type ScreenSight = {
  hidden: () => boolean;
  watchShown: (onShown: () => void) => () => void;
};

// Picture URLs in a list are signed for ten minutes. A list kept on screen
// longer would show broken pictures, so it is fetched again quietly just
// before they lapse, or when the screen comes back after they did. Shared
// by the web (the tab) and the app (the app in front).
export function useSignedMediaRefresh({ demo, loadSpots, spots }: SignedMediaRefreshInput, sight: ScreenSight) {
  const load = useRef(loadSpots);
  load.current = loadSpots;
  // When the last reload that landed started, and when the last one was tried.
  const lastRefreshAt = useRef(0);
  const lastAttemptAt = useRef(0);

  useEffect(() => {
    if (demo) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    // A quiet reload renews the first page, so only that page decides when.
    const dueAtMs = () => {
      const notBefore = lastRefreshAt.current ? (lastRefreshAt.current + 2 * LEAD_MS) / 1000 : 0;
      const due = mediaRefreshDueAt(spots.slice(0, SPOT_PAGE_SIZE), notBefore);
      return due === null ? null : due * 1000 - LEAD_MS;
    };
    const arm = () => {
      clearTimeout(timer);
      const due = dueAtMs();
      if (disposed || due === null) return;
      const now = Date.now();
      timer = setTimeout(refresh, Math.max(due - now, lastAttemptAt.current + MIN_GAP_MS - now, 0));
    };
    const refresh = () => {
      timer = undefined;
      if (sight.hidden()) return;
      // A reload that landed since this was armed may have moved the due time.
      const due = dueAtMs();
      if (due === null || due > Date.now()) return arm();
      const startedAt = Date.now();
      lastAttemptAt.current = startedAt;
      void load.current(false, false, true).then(
        (ran) => {
          // A list that landed re-runs this effect, judged by this reload.
          if (ran === true) lastRefreshAt.current = startedAt;
          else arm();
        },
        arm,
      );
    };
    arm();
    const unwatch = sight.watchShown(arm);
    return () => {
      disposed = true;
      unwatch();
      clearTimeout(timer);
    };
  }, [demo, spots]);
}
