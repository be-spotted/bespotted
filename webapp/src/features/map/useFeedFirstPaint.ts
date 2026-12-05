import { useEffect, useRef, useState } from "react";

// Longest the feed holds its skeleton for the position and the topics.
const FIRST_PAINT_WAIT_MS = 1500;

export type FeedFirstPaintInput = {
  demo: boolean;
  hubsLoading: boolean;
  locationPending: boolean;
  remoteHubsCount: number;
};

// The feed's first rows wait, behind the skeleton, for the two answers that
// reorder or reshape them: the position (zones and distances) and the topics
// (the pills under the text). A cached or early list would otherwise paint and
// then jump. Once open it stays open: later changes are ordinary updates.
export function useFeedFirstPaint({ demo, hubsLoading, locationPending, remoteHubsCount }: FeedFirstPaintInput) {
  const hubsAsked = useRef(false);
  if (hubsLoading) hubsAsked.current = true;
  const hubsAnswered = demo || remoteHubsCount > 0 || (hubsAsked.current && !hubsLoading);
  const settled = !locationPending && hubsAnswered;
  const [ready, setReady] = useState(settled);
  if (settled && !ready) setReady(true);

  useEffect(() => {
    if (ready) return;
    const timer = window.setTimeout(() => setReady(true), FIRST_PAINT_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [ready]);

  return ready;
}
