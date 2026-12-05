import React from "react";
import { mdiRefresh } from "@mdi/js";

import { LIST_EMPTY_COPY } from "@shared/i18n/listEmptyCopy";
import { SHELL_COPY } from "@shared/i18n/shellCopy";

import { IconButton } from "../../ui/controls";
import { EmptyState } from "../../ui/EmptyState";
import { PostSkeleton } from "../../ui/PostSkeleton";
import { Sheet, SheetHeader } from "../../ui/Sheet";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { FeedSpotItem } from "../map/FeedSpotItem";

export function SavedSpotsSheet({ ctx }: { ctx: MapCtx }) {
  const { t } = ctx;
  if (!ctx.savedSpotsOpen) return null;
  const leave = () => {
    ctx.setSavedSpotsOpen(false);
    ctx.setProfileOpen(false);
  };
  return (
    <Sheet label={t.savedSpots}>
      <SheetHeader
        nav={{
          kind: "back",
          language: ctx.language,
          onClick: () => ctx.navigateBack(ctx.closeSavedSpots),
        }}
        title={t.savedSpots}
      >
        {ctx.savedSpots.length ? (
          <IconButton
            icon={mdiRefresh}
            label={t.refreshSpots}
            loading={ctx.savedSpotsLoading}
            onClick={() => void ctx.loadSavedSpots()}
          />
        ) : null}
      </SheetHeader>
      <div className="sheet-scroll">
        {!ctx.savedSpots.length ? (
          ctx.savedSpotsLoading ? (
            <PostSkeleton label={SHELL_COPY[ctx.language].loading} />
          ) : (
            <EmptyState
              title={LIST_EMPTY_COPY[ctx.language].savedEmpty}
              hint={LIST_EMPTY_COPY[ctx.language].savedReminder}
            />
          )
        ) : (
          ctx.savedSpots.map((item) => (
            <React.Fragment key={item.id}>
              <FeedSpotItem ctx={ctx} item={item} onLeave={leave} />
              <hr className="feed-divider" />
            </React.Fragment>
          ))
        )}
      </div>
    </Sheet>
  );
}
