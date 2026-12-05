import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { ApiRequestError } from "../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../lib/api/client";
import type { DirectMessage, MessageReaction } from "../../lib/api/messagesApi";
import {
  THREAD_PAGE_SIZE,
  continuesShown,
  mergeMessages,
  olderCursor,
  withNewestPage,
} from "./messageLogic";

const THREAD_POLL_MS = 5_000;
const NO_MESSAGES: DirectMessage[] = [];
const NOTHING_FORGOTTEN: ReadonlySet<string> = new Set();

// What one chat has shown so far. Keyed by conversation, so a poll or an older
// page that belongs to another chat can never land in this one.
type ChatHistory = { conversationId: string | null; messages: DirectMessage[]; complete: boolean };
const NO_HISTORY: ChatHistory = { conversationId: null, messages: NO_MESSAGES, complete: false };

// A block or a ban takes the other person, and the conversation, away.
export const isGone = (error: unknown) =>
  error instanceof ApiRequestError && error.status === 404;

export const threadKey = (baseKey: readonly unknown[], conversationId: string | null) =>
  [...baseKey, "thread", conversationId] as const;

type ChatThreadInput = {
  api: BespottedApi;
  baseKey: readonly unknown[];
  conversationId: string | null;
  enabled: boolean;
  onLoadFailed: () => void;
};

// The messages of the open chat: the newest page is polled, older pages are
// added on request, and both are kept together while the chat stays open.
export function useChatThread({
  api,
  baseKey,
  conversationId,
  enabled,
  onLoadFailed,
}: ChatThreadInput) {
  const queryClient = useQueryClient();
  const [history, setHistory] = useState<ChatHistory>(NO_HISTORY);
  const [olderLoading, setOlderLoading] = useState(false);
  // Messages the viewer deleted in this chat. They are hidden by id until the
  // chat closes: cutting them out of the polled page would make a full page
  // look like the whole conversation.
  const [forgotten, setForgotten] = useState(NOTHING_FORGOTTEN);

  const newest = useQuery({
    queryKey: threadKey(baseKey, conversationId),
    queryFn: ({ signal }) => api.messages.thread(conversationId ?? "", null, { signal }),
    enabled: enabled && !!conversationId,
    refetchInterval: THREAD_POLL_MS,
    // A closed chat is asked for again when it reopens, never shown from memory.
    gcTime: 0,
    retry: (failures, error) => !isGone(error) && failures < 2,
  });
  const newestPage = conversationId ? newest.data : undefined;

  const loaded = useMemo(() => {
    if (!conversationId) return NO_MESSAGES;
    if (history.conversationId !== conversationId) return newestPage ?? NO_MESSAGES;
    return newestPage
      ? withNewestPage(history.messages, newestPage, THREAD_PAGE_SIZE)
      : history.messages;
  }, [conversationId, history, newestPage]);
  const messages = useMemo(
    () => (forgotten.size ? loaded.filter((message) => !forgotten.has(message.id)) : loaded),
    [forgotten, loaded],
  );

  useEffect(() => {
    // A closed chat forgets what it showed: it may have moved on by more than
    // a page before it opens again.
    if (!conversationId) {
      setForgotten(NOTHING_FORGOTTEN);
      return setHistory(NO_HISTORY);
    }
    if (!newestPage) return;
    setHistory((current) => {
      const same = current.conversationId === conversationId;
      const whole = newestPage.length < THREAD_PAGE_SIZE;
      return {
        conversationId,
        messages: same
          ? withNewestPage(current.messages, newestPage, THREAD_PAGE_SIZE)
          : newestPage,
        complete:
          whole || (same && continuesShown(current.messages, newestPage) && current.complete),
      };
    });
  }, [conversationId, newestPage]);

  const loadOlder = async () => {
    const cursor = olderCursor(loaded);
    const id = conversationId;
    if (!id || !cursor || olderLoading) return;
    setOlderLoading(true);
    try {
      const page = await api.messages.thread(id, cursor);
      // Only onto the list the cursor came from: a poll may have replaced it.
      setHistory((current) =>
        current.conversationId === id && current.messages[0]?.id === cursor.beforeId
          ? {
              ...current,
              messages: mergeMessages(page, current.messages),
              complete: page.length < THREAD_PAGE_SIZE,
            }
          : current,
      );
    } catch {
      onLoadFailed();
    } finally {
      setOlderLoading(false);
    }
  };

  // A message the viewer just deleted leaves at once, before the next poll.
  const forget = (message: DirectMessage) => {
    setForgotten((current) => new Set(current).add(message.id));
    void queryClient.invalidateQueries({
      queryKey: threadKey(baseKey, message.conversationId),
    });
  };

  // Confirmed reactions go where the message is kept, so they also stick on
  // an older message that no poll brings back.
  const storeReactions = (messageId: string, reactions: MessageReaction[]) => {
    const update = (list: DirectMessage[]) =>
      list.map((message) => (message.id === messageId ? { ...message, reactions } : message));
    setHistory((current) => ({ ...current, messages: update(current.messages) }));
    queryClient.setQueryData<DirectMessage[]>(threadKey(baseKey, conversationId), (current) =>
      current ? update(current) : current,
    );
  };

  return {
    forget,
    hasOlder:
      !!conversationId && history.conversationId === conversationId && !history.complete,
    loadOlder,
    messages,
    newestCount: newestPage?.length ?? 0,
    olderLoading,
    pending: newest.isPending,
    storeReactions,
  };
}
