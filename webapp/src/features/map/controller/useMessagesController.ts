import { useMessages } from "@shared/features/messages/useMessages";

import { Alert } from "../../../ui/AlertHost";
import type { RepliesCtx } from "./useRepliesController";

export function useMessagesController(c: RepliesCtx) {
  const messages = useMessages({ ...c, alert: Alert.alert });
  // On a phone the messages panel covers the map like every other panel, so
  // the map's own buttons and the feed step aside for it.
  return { ...messages, fullScreenOpen: c.fullScreenOpen || messages.messagesOpen };
}

export type MessagesCtx = RepliesCtx & ReturnType<typeof useMessagesController>;
