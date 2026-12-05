import { useFeedbackForm } from "@shared/features/moderation/useFeedbackForm";

import { showFeedbackThanks } from "../../moderation/FeedbackThanks";
import type { BackNav } from "./useBackStack";
import type { FormattersCtx } from "./useFormatters";
import type { useDraftHubPlace } from "./useDraftHubPlace";
import type { usePlaceHubOverrides } from "@shared/features/map/usePlaceHubOverrides";
import type { useSearchReturn } from "./useSearchReturn";
import type { useSearchSelection } from "./useSearchSelection";
import type { ShowOnMap } from "./useShowOnMap";
import type { useSpotGroupPanel } from "@shared/features/map/feed/useSpotGroupPanel";

// The feedback form. Operator tools live in the operator panel (admin/).
export function useTrustPanelsWeb(c: FormattersCtx) {
  return useFeedbackForm({
    analytics: { captureReportedBug: c.analytics.captureReportedBug },
    api: c.api,
    currentUserId: c.currentUserId,
    demo: c.demo,
    language: c.language,
    readOnlyGuest: c.readOnlyGuest,
    requireAuth: c.requireAuth,
    setSettingsOpen: c.setSettingsOpen,
    setSnack: c.setSnack,
    thanks: showFeedbackThanks,
    track: c.track,
  });
}

export type MapCtx = FormattersCtx &
  ReturnType<typeof useTrustPanelsWeb> &
  ReturnType<typeof useSpotGroupPanel> &
  ReturnType<typeof usePlaceHubOverrides> &
  ReturnType<typeof useSearchSelection> &
  ReturnType<typeof useDraftHubPlace> &
  BackNav &
  ReturnType<typeof useSearchReturn> &
  ShowOnMap;
