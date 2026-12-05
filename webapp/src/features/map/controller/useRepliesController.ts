import { useReplies } from "@shared/features/map/replies/useReplies";

import { Alert } from "../../../ui/AlertHost";
import type { SpotActionsCtx } from "./useSpotActionsController";

export function useRepliesController(c: SpotActionsCtx) {
  return useReplies({ ...c, alert: Alert.alert });
}

export type RepliesCtx = SpotActionsCtx & ReturnType<typeof useRepliesController>;
