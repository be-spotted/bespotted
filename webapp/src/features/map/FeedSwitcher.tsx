import { useRef } from "react";
import type { HTMLAttributes } from "react";
import { mdiArrowLeft } from "@mdi/js";

import { feedChips } from "@shared/features/map/hubPresentation";
import { SHELL_COPY } from "@shared/i18n/shellCopy";
import { topicFromHubId } from "@shared/lib/text";

import { IconButton } from "../../ui/controls";
import { Tabs } from "../../ui/Tabs";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

type DragHandlers = HTMLAttributes<HTMLElement>;

// The end of a sheet drag is not a tap on the control under it.
function useDragTapGuard(dragHandlers: DragHandlers) {
  const pressedAt = useRef(0);
  return {
    ...dragHandlers,
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      pressedAt.current = event.clientY;
      dragHandlers.onPointerDown?.(event);
    },
    wasDrag: (event: React.MouseEvent) => event.detail !== 0 && Math.abs(event.clientY - pressedAt.current) > 8,
  };
}

// Phone: the feed names as text tabs, the current one underlined. Any tap,
// also on the current name, starts the cards over at the first one and drops
// a feed narrowed to the map area, back to the whole feed.
export function FeedSwitcher({
  ctx,
  onRestart,
  dragHandlers = {},
}: {
  ctx: MapCtx;
  onRestart: () => void;
  dragHandlers?: DragHandlers;
}) {
  const chips = feedChips(ctx.primaryFeedHubs, ctx);
  const { wasDrag, ...handlers } = useDragTapGuard(dragHandlers);
  const choose = (id: string) => {
    const chip = chips.find((item) => item.id === id);
    if (!chip) return;
    onRestart();
    if (ctx.activeFeedArea) ctx.clearFeedArea();
    if (!chip.active) ctx.selectFeedChip(chip.id);
  };
  return (
    <Tabs
      fit
      compact
      className="feed-switcher"
      label={SHELL_COPY[ctx.language].feedSwitcher}
      tabs={chips.map((chip) => ({ key: chip.id, label: chip.title }))}
      current={chips.find((chip) => chip.active)?.id ?? null}
      onSelect={choose}
      rootProps={{
        ...handlers,
        onClickCapture: (event) => {
          if (wasDrag(event)) event.stopPropagation();
        },
      }}
    />
  );
}

// Phone map state, the line above the cards: the switcher while the cards show
// one of its feeds, otherwise the name of the list shown and the way back.
export function FeedCaption({
  ctx,
  onRestart,
  dragHandlers,
  title,
}: {
  ctx: MapCtx;
  onRestart: () => void;
  dragHandlers: DragHandlers;
  /** A list that is not one of the feeds (the country view): its name in place of the feed names. */
  title?: string;
}) {
  const onFeed = !title && feedChips(ctx.primaryFeedHubs, ctx).some((chip) => chip.active);
  const { wasDrag, ...handlers } = useDragTapGuard(dragHandlers);
  return (
    <div className="feed-switcher-caption">
      {onFeed ? (
        <FeedSwitcher ctx={ctx} onRestart={onRestart} dragHandlers={dragHandlers} />
      ) : (
        <div
          className="feed-switcher-other"
          onClickCapture={(event) => {
            if (wasDrag(event)) event.stopPropagation();
          }}
          {...handlers}
        >
          {!title && topicFromHubId(ctx.activeHubId) ? (
            <IconButton icon={mdiArrowLeft} size={20} label={ctx.t.back} onClick={ctx.closeTopicHub} />
          ) : null}
          <span>{title ?? ctx.feedCaption}</span>
        </div>
      )}
    </div>
  );
}

// The bar on top of the sheet. In the map state a tap on it opens the list,
// as a swipe up does.
export function FeedHandle({ ctx, mapState, dragHandlers, onOpen }: {
  ctx: MapCtx;
  mapState: boolean;
  dragHandlers: DragHandlers;
  onOpen: () => void;
}) {
  const { wasDrag, ...handlers } = useDragTapGuard(dragHandlers);
  if (!mapState) {
    return (
      <div className="feed-puller" {...dragHandlers}>
        <span className="feed-handle" />
      </div>
    );
  }
  return (
    <button
      type="button"
      className="feed-puller"
      aria-label={SHELL_COPY[ctx.language].showList}
      {...handlers}
      onClick={(event) => {
        if (!wasDrag(event)) onOpen();
      }}
    >
      <span className="feed-handle" />
    </button>
  );
}
