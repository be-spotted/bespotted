import React, { useCallback, useEffect, useRef, useState } from "react";
import type { HTMLAttributes } from "react";
import { mdiArrowLeft } from "@mdi/js";

import type { SpotWithMetrics } from "@shared/app/types";
import { hubCountLine, hubMeetupsLine, postCountLabel } from "@shared/features/map/spotPin";
import { SPOT_GROUP_COPY, SPOT_GROUP_SORTS } from "@shared/features/map/spotGroups";

import { IconButton } from "../../ui/controls";
import { EmptyState } from "../../ui/EmptyState";
import { PostSkeleton } from "../../ui/PostSkeleton";
import { Tabs } from "../../ui/Tabs";
import type { MapCtx } from "./controller/useTrustPanelsWeb";
import { isMapPoint } from "@shared/features/map/feed/mapSpotStore";
import { SHELL_COPY } from "@shared/i18n/shellCopy";
import type { OpenSpotGroup } from "@shared/features/map/feed/useSpotGroupPanel";
import { FeedSpotItem } from "./FeedSpotItem";
import { trackedSection } from "./trackedSection";
import { useListImpressions } from "./useListImpressions";

// Each row renders again only when its post or a value it shows changed.
const FeedRowItem = trackedSection(FeedSpotItem);

// Rows are added as the reader scrolls, so a place with a thousand posts
// renders only what has been reached.
const PAGE = 30;

function SpotGroupList({ ctx, spots, active }: { ctx: MapCtx; spots: SpotWithMetrics[]; active: boolean }) {
  const [shown, setShown] = useState(PAGE);
  const contentRef = useRef<HTMLDivElement>(null);
  const onScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      if (shown >= spots.length) return;
      const target = event.currentTarget;
      const remaining = target.scrollHeight - target.clientHeight - target.scrollTop;
      if (remaining <= target.clientHeight) setShown((count) => count + PAGE);
    },
    [shown, spots.length],
  );
  const reached = spots.slice(0, shown);
  const { loading, rows } = useGroupCards(ctx, reached);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const recordRef = useRef(ctx.recordSpotImpression);
  recordRef.current = ctx.recordSpotImpression;
  const onSeenSpot = useCallback((spotId: string) => {
    const spot = rowsRef.current.find((item) => item.id === spotId);
    if (spot) recordRef.current(spot);
  }, []);
  useListImpressions({ containerRef: contentRef, active: active && rows.length > 0, onSeen: onSeenSpot });
  if (!spots.length) {
    return (
      <div className="feed-content">
        <EmptyState title={SPOT_GROUP_COPY[ctx.language].empty} />
      </div>
    );
  }
  return (
    <div className="feed-content" ref={contentRef} onScroll={onScroll}>
      {rows.map((item) => (
        <React.Fragment key={item.id}>
          <FeedRowItem ctx={ctx} item={item} />
          <hr className="feed-divider" />
        </React.Fragment>
      ))}
      <div className="feed-list-footer">
        {loading ? <PostSkeleton label={SHELL_COPY[ctx.language].loading} rows={1} /> : null}
      </div>
    </div>
  );
}

// Rows of posts the map knows only by their points wait for their cards. While
// they load, the list stops at the first of them, so rows never jump; a card
// that cannot load is left out.
function useGroupCards(ctx: MapCtx, reached: SpotWithMetrics[]) {
  const missing = reached.filter(isMapPoint).map((spot) => spot.id);
  const missingKey = missing.join(",");
  const [settledKey, setSettledKey] = useState("");
  const { loadMapSpotCards } = ctx;
  useEffect(() => {
    if (!missingKey) return;
    let live = true;
    void loadMapSpotCards(missingKey.split(",")).finally(() => {
      if (live) setSettledKey(missingKey);
    });
    return () => {
      live = false;
    };
  }, [loadMapSpotCards, missingKey]);
  const loading = !!missingKey && settledKey !== missingKey;
  const firstPoint = reached.findIndex(isMapPoint);
  const rows = loading && firstPoint >= 0 ? reached.slice(0, firstPoint) : reached.filter((spot) => !isMapPoint(spot));
  return { loading, rows };
}

// A group without a name has its counts as the title: the posts in the big
// line and today's meetups under it, so the title fits beside the buttons.
const titleOf = (ctx: MapCtx, group: OpenSpotGroup) => {
  const now = Date.now();
  if (group.name) return { title: group.name, subtitle: hubCountLine(ctx.spotGroupSpots, ctx.language, now) };
  return {
    title: postCountLabel(ctx.spotGroupSpots.length, ctx.language),
    subtitle: hubMeetupsLine(ctx.spotGroupSpots, ctx.language, now),
  };
};

export function SpotGroupFeed({
  ctx,
  group,
  dragHandlers,
  active = true,
}: {
  ctx: MapCtx;
  group: OpenSpotGroup;
  dragHandlers: HTMLAttributes<HTMLDivElement>;
  active?: boolean;
}) {
  const copy = SPOT_GROUP_COPY[ctx.language];
  const { title, subtitle } = titleOf(ctx, group);
  return (
    <>
      <div className="feed-header spot-group-header">
        <IconButton icon={mdiArrowLeft} size={22} label={copy.back} onClick={() => ctx.navigateBack(ctx.closeSpotGroup)} />
        <div className="feed-title-wrap" {...dragHandlers}>
          <h2 className="feed-title">{title}</h2>
          {subtitle ? <div className="feed-subtitle">{subtitle}</div> : null}
        </div>
      </div>
      <Tabs
        tabs={SPOT_GROUP_SORTS.map((sort) => ({ key: sort, label: copy[sort] }))}
        current={ctx.spotGroupSort}
        label={copy.sortBy}
        onSelect={ctx.setSpotGroupSort}
      />
      <SpotGroupList key={`${group.id}|${ctx.spotGroupSort}`} ctx={ctx} spots={ctx.spotGroupSpots} active={active} />
    </>
  );
}
