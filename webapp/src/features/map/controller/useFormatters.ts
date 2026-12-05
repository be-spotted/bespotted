import { useMemo } from "react";

import { selectedAuthorText } from "@shared/features/map/feed/feedHeader";
import { createSpotFormatters } from "@shared/features/map/spotFormatters";
import { SHELL_COPY } from "@shared/i18n/shellCopy";

import { NEARBY_HUB_ID } from "../../../lib/config";
import type { ComposerCtx } from "./useComposerController";

export function useFormatters(c: ComposerCtx) {
  const { language, t } = c;
  const formatters = useMemo(() => createSpotFormatters(language), [language]);

  // Without a known position "your area" is not true. A fix still on its way
  // counts as known, so the header does not gain a line when it lands.
  const lead = c.feedFollowingOnly ? t.followingFeedSubtitle : c.activeHub.subtitle;
  const nearbyWithoutPosition =
    c.activeHubId === NEARBY_HUB_ID &&
    !c.feedFollowingOnly &&
    !c.sharedPosition &&
    !c.locationPending;

  // The title is the selected feed's own tab label, so the header and the
  // tabs never disagree; a feed narrowed to the map area says so under it.
  const header = {
    feedHeaderTitle: c.feedFollowingOnly ? t.followingFeed : c.activeHub.title,
    feedHeaderSubtitle: c.activeFeedArea
      ? SHELL_COPY[language].feedAreaTitle
      : nearbyWithoutPosition
        ? ""
        : lead,
  };

  return {
    ...header,
    feedCaption: header.feedHeaderTitle,
    ...formatters,
    ...selectedAuthorText(c.selected),
  };
}

export type FormattersCtx = ComposerCtx & ReturnType<typeof useFormatters>;
