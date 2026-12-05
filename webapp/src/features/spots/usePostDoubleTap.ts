import { useEffect, useRef } from "react";

import type { SpotWithMetrics } from "@shared/app/types";

import { forgetTap, isSecondTap, likeByDoubleTap, rememberTap, tapsThePost } from "./doubleTapLike";

type PostDoubleTapCtx = {
  readOnlyGuest: boolean;
  toggleLike: (spot: SpotWithMetrics) => unknown;
};

// Double tap in the open post. A tap on its text or photo counts; the second
// tap of a double tap begun on its feed row counts wherever it lands in the
// post, since the row was replaced by the post under the finger. Listening on
// the document in the capture phase stops that second tap before a control
// under it acts.
export function usePostDoubleTap(ctx: PostDoubleTapCtx, spot: SpotWithMetrics | null, onLike: () => void) {
  const latest = useRef({ ctx, spot, onLike });
  latest.current = { ctx, spot, onLike };

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const { ctx, spot, onLike } = latest.current;
      const target = event.target as Element | null;
      if (!spot || !target?.closest?.(".detail-sheet")) return;
      const onPost = !!target.closest(".detail-body") && tapsThePost(event);
      if (isSecondTap(spot.id, event, onPost ? ["row", "post"] : ["row"])) {
        event.preventDefault();
        event.stopPropagation();
        onLike();
        likeByDoubleTap(ctx, spot, event);
      } else if (onPost) rememberTap(spot.id, "post", event);
      else forgetTap();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
}
