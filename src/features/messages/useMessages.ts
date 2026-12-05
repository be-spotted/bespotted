import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { AppLanguage } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { userErrorMessage } from "../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../lib/api/client";
import type { Conversation, DirectMessage, ReactionEmoji } from "../../lib/api/messagesApi";
import { useOperationalFlags } from "../../lib/OperationalFlagsProvider";
import { queryKeys } from "../../lib/query/queryKeys";
import type { MapAlert } from "../map/composer/useSpotRemoval";
import { useSubmitGuard } from "../spots/useSubmitGuard";
import {
  badgeCount,
  chatMode,
  mergeMessages,
  personOf,
  type ChatPerson,
  type ChatSpot,
} from "./messageLogic";
import { REACTIONS_COPY } from "./messageReactions";
import { MESSAGES_COPY } from "./messagesCopy";
import { isGone, threadKey, useChatThread } from "./useChatThread";
import { useMessageReactions } from "./useMessageReactions";

const LIST_POLL_MS = 15_000;
const CHAT_POLL_MS = 5_000;
const NO_CONVERSATIONS: Conversation[] = [];

export type MessagesTab = "inbox" | "requests";

export type MessagesInput = {
  alert: MapAlert;
  api: BespottedApi;
  canInteract: (reason: string) => boolean;
  currentUserId: string;
  demo: boolean;
  language: AppLanguage;
  readOnlyGuest: boolean;
  setSnack: (message: string) => void;
  t: (typeof COPY)[AppLanguage];
};

// Private messages: the badge, the two lists and one open chat. Everything is
// polled; nothing here runs while the operator keeps the feature off.
export function useMessages({
  alert,
  api,
  canInteract,
  currentUserId,
  demo,
  language,
  readOnlyGuest,
  setSnack,
  t,
}: MessagesInput) {
  const copy = MESSAGES_COPY[language];
  const flags = useOperationalFlags();
  const messagesAvailable =
    flags.directMessagesEnabled && !demo && !readOnlyGuest && !!currentUserId;
  const queryClient = useQueryClient();
  const baseKey = useMemo(() => queryKeys.messages(currentUserId), [currentUserId]);
  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: baseKey }),
    [baseKey, queryClient],
  );

  const [messagesOpen, setMessagesOpen] = useState(false);
  const [messagesTab, setMessagesTab] = useState<MessagesTab>("inbox");
  const [chatPerson, setChatPerson] = useState<ChatPerson | null>(null);
  const [chatSpot, setChatSpot] = useState<ChatSpot | null>(null);
  const [messageDraft, setMessageDraft] = useState("");
  const chatUserId = messagesOpen ? (chatPerson?.userId ?? null) : null;

  // No timer here: the notification poll refreshes this with every answer.
  const unread = useQuery({
    queryKey: queryKeys.messagesUnread(currentUserId),
    queryFn: ({ signal }) => api.messages.unread({ signal }),
    enabled: messagesAvailable,
  });
  const list = useQuery({
    queryKey: [...baseKey, "list", messagesTab],
    queryFn: ({ signal }) => api.messages.conversations(messagesTab === "requests", { signal }),
    enabled: messagesAvailable && messagesOpen && !chatUserId,
    refetchInterval: LIST_POLL_MS,
  });
  const chat = useQuery({
    queryKey: [...baseKey, "with", chatUserId],
    queryFn: ({ signal }) => api.messages.with(chatUserId ?? "", { signal }),
    enabled: messagesAvailable && !!chatUserId,
    refetchInterval: CHAT_POLL_MS,
    // A closed chat is asked for again when it reopens, never shown from memory.
    gcTime: 0,
    retry: (failures, error) => !isGone(error) && failures < 2,
  });
  // A block or a ban takes the person away while the chat is open.
  const chatGone = !!chatUserId && isGone(chat.error);
  const conversation = chatUserId && !chatGone ? (chat.data?.conversation ?? null) : null;
  const conversationId = conversation?.id ?? null;
  const thread = useChatThread({
    api,
    baseKey,
    conversationId,
    enabled: messagesAvailable,
    onLoadFailed: () => setSnack(copy.loadFailed),
  });

  const mode = !chatUserId ? null : chatGone ? ("unavailable" as const) : chatMode(chat.data);
  const reactions = useMessageReactions({
    api,
    currentUserId,
    enabled: mode === "open",
    messages: thread.messages,
    onFailed: () => setSnack(REACTIONS_COPY[language].failed),
    store: thread.storeReactions,
  });

  // Reading the open chat clears its unread mark.
  const unreadInChat = conversation?.unreadCount ?? 0;
  useEffect(() => {
    if (!conversationId || unreadInChat === 0) return;
    void api.messages
      .markRead(conversationId)
      .then(refresh)
      .catch(() => undefined);
  }, [api, conversationId, thread.newestCount, refresh, unreadInChat]);

  const openMessages = () => {
    if (!canInteract("messages")) return;
    setChatPerson(null);
    setChatSpot(null);
    setMessagesOpen(true);
  };

  const closeMessages = () => {
    setMessagesOpen(false);
    setChatPerson(null);
    setChatSpot(null);
  };

  const openChat = (person: ChatPerson, spot: ChatSpot | null = null) => {
    if (!canInteract("messages")) return;
    if (person.userId !== chatPerson?.userId) setMessageDraft("");
    setChatPerson(person);
    setChatSpot(spot);
    setMessagesOpen(true);
  };

  const openConversation = (item: Conversation) => openChat(personOf(item));

  const closeChat = () => {
    setChatPerson(null);
    setChatSpot(null);
    void refresh();
  };

  const sendGuard = useSubmitGuard();
  const sendMessageOnce = async () => {
    const body = messageDraft.trim();
    if (!chatPerson || !body || !canInteract("messages")) return;
    const quoted = chatSpot;
    try {
      const sent = await api.messages.send({
        recipientId: chatPerson.userId,
        body,
        ...(quoted ? { spotId: quoted.id } : {}),
      });
      setMessageDraft((current) => (current.trim() === body ? "" : current));
      // Only the quote that was sent: another chat may have opened meanwhile.
      setChatSpot((current) => (current === quoted ? null : current));
      const withKey = [...baseKey, "with", chatPerson.userId];
      const sentThreadKey = threadKey(baseKey, sent.conversation.id);
      // A poll asked before the send may answer after it and wipe the message.
      await Promise.all([
        queryClient.cancelQueries({ queryKey: withKey, exact: true }),
        queryClient.cancelQueries({ queryKey: sentThreadKey, exact: true }),
      ]);
      queryClient.setQueryData(withKey, {
        conversation: sent.conversation,
        canMessage: sent.conversation.state !== "pending",
      });
      queryClient.setQueryData<DirectMessage[]>(
        sentThreadKey,
        (current) => mergeMessages(current ?? [], [sent.message]),
      );
    } catch (error: unknown) {
      setSnack(userErrorMessage(error, copy.sendFailed));
      void refresh();
    }
  };

  const acceptRequest = async () => {
    if (!conversationId || !canInteract("messages")) return;
    try {
      await api.messages.accept(conversationId);
      await refresh();
    } catch (error: unknown) {
      setSnack(userErrorMessage(error, copy.actionFailed));
    }
  };

  const declineRequest = () => {
    if (!conversationId) return;
    const id = conversationId;
    alert(copy.declineTitle, copy.declineBody, [
      { text: t.cancel, style: "cancel" },
      { text: copy.decline, style: "destructive", onPress: () => void decline(id) },
    ]);
  };
  const decline = async (id: string) => {
    try {
      await api.messages.decline(id);
      setChatPerson(null);
      // Only the lists: the declined chat is gone and must not be asked for again.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...baseKey, "list"] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.messagesUnread(currentUserId) }),
      ]);
    } catch (error: unknown) {
      setSnack(userErrorMessage(error, copy.actionFailed));
    }
  };

  const confirmDeleteMessage = (message: DirectMessage) =>
    alert(copy.deleteTitle, copy.deleteBody, [
      { text: t.cancel, style: "cancel" },
      { text: copy.delete, style: "destructive", onPress: () => void removeMessage(message) },
    ]);
  const removeMessage = async (message: DirectMessage) => {
    try {
      await api.messages.remove(message.id);
      thread.forget(message);
      await refresh();
    } catch (error: unknown) {
      setSnack(userErrorMessage(error, copy.actionFailed));
    }
  };

  return {
    acceptRequest,
    chatLoading:
      !!chatUserId && !chatGone && (chat.isPending || (!!conversationId && thread.pending)),
    chatMessages: reactions.messages,
    chatMode: mode,
    chatPerson: chatUserId ? chatPerson : null,
    chatSpot,
    closeChat,
    closeMessages,
    confirmDeleteMessage,
    conversations: list.data ?? NO_CONVERSATIONS,
    conversationsFailed: list.isError,
    conversationsLoading: list.isPending,
    declineRequest,
    hasOlderMessages: thread.hasOlder,
    loadOlderMessages: thread.loadOlder,
    messageDraft,
    messageRequestsCount: unread.data?.requests ?? 0,
    messageSending: sendGuard.busy,
    messagesAvailable,
    messagesBadge: messagesAvailable ? badgeCount(unread.data) : 0,
    messagesCopy: copy,
    messagesOpen: messagesAvailable && messagesOpen,
    messagesTab,
    olderLoading: thread.olderLoading,
    openChat,
    openConversation,
    openMessages,
    reactToMessage: (message: DirectMessage, emoji: ReactionEmoji) =>
      canInteract("messages") ? reactions.react(message, emoji) : undefined,
    reactionsAvailable: reactions.supported,
    refreshConversations: () => list.refetch().then(() => undefined),
    sendMessage: () => sendGuard.run(sendMessageOnce),
    setChatSpot,
    setMessageDraft,
    setMessagesOpen,
    setMessagesTab,
  };
}
