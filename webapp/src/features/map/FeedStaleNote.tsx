import { mdiRefresh } from "@mdi/js";

import { MAP_COPY } from "@shared/features/map/mapCopy";

import { MdiIcon } from "../../ui/MdiIcon";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

type StaleCtx = Pick<MapCtx, "feedLoadFailed" | "feedStale" | "language" | "loadSpots">;

// The list on screen is an older one because its last load failed: one quiet
// line that says which case it is, with the retry. It stays until a load
// works, since a toast would leave the old list looking current.
// `short` is the phone's label over the map, where one or two words fit; the
// full sentence is its accessible name. There the retry is an icon, so the
// status word never has to be cut, whatever the language.
export function FeedStaleNote({ ctx, className, short = false }: { ctx: StaleCtx; className: string; short?: boolean }) {
  // With nothing to show, the empty state says the load failed instead.
  if (!ctx.feedStale || ctx.feedLoadFailed) return null;
  const copy = MAP_COPY[ctx.language];
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const full = offline ? copy.feedStaleOffline : copy.feedStale;
  const shown = short ? (offline ? copy.feedStaleOfflineShort : copy.feedStaleShort) : full;
  return (
    <div className={`feed-stale ${className}`} role="status">
      <span className="feed-stale-text" title={short ? full : undefined}>
        {shown}
        {short ? <span className="visually-hidden">. {full}</span> : null}
      </span>
      <button
        type="button"
        className="feed-stale-retry"
        aria-label={short ? copy.feedRetry : undefined}
        title={short ? copy.feedRetry : undefined}
        onClick={() => void ctx.loadSpots(false, true)}
      >
        {short ? <MdiIcon path={mdiRefresh} size={20} /> : copy.feedRetry}
      </button>
    </div>
  );
}
