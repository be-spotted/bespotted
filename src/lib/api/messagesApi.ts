import { jsonBody, queryString, readJson, segment, type ApiRequest } from "./request";
import type { ApiCallOptions } from "./types";

// `request` waits for this viewer, `pending` waits for the other person.
export type ConversationState = "accepted" | "request" | "pending";

export type Conversation = {
  id: string;
  state: ConversationState;
  otherUserId: string;
  otherHandle: string;
  otherDisplayName: string;
  otherAvatarUrl?: string | null;
  otherAvatarSmallUrl?: string | null;
  lastMessageSenderId: string;
  lastMessageBody: string;
  lastMessageAt: string;
  unreadCount: number;
};

export type ReactionEmoji = "heart" | "laugh" | "wow" | "sad" | "thumbs_up" | "fire";
export type MessageReaction = { userId: string; emoji: string };

export type DirectMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  spotId?: string;
  spotCaption?: string;
  // Missing before the server knew reactions.
  reactions?: MessageReaction[];
};

export type MessagePolicy = "everyone" | "following" | "nobody";
export type MessageCursor = { before: string; beforeId: string };
export type UnreadMessages = { unread: number; requests: number };
export type ConversationWith = { conversation: Conversation | null; canMessage: boolean };
export type NewMessageInput = { recipientId: string; body: string; spotId?: string };
export type SentMessage = { conversation: Conversation; message: DirectMessage };

export function createMessagesApi(request: ApiRequest) {
  const conversationPath = (id: string) => `/api/messages/conversations/${segment(id)}`;
  return {
    unread: async ({ signal }: ApiCallOptions = {}) =>
      readJson<UnreadMessages>(await request("/api/messages/unread", { signal })),
    conversations: async (requests: boolean, { signal }: ApiCallOptions = {}) =>
      readJson<Conversation[]>(
        await request(`/api/messages/conversations${queryString({ requests })}`, { signal }),
      ),
    with: async (userId: string, { signal }: ApiCallOptions = {}) =>
      readJson<ConversationWith>(
        await request(`/api/messages/with/${segment(userId)}`, { signal }),
      ),
    thread: async (
      conversationId: string,
      cursor: MessageCursor | null,
      { signal }: ApiCallOptions = {},
    ) =>
      readJson<DirectMessage[]>(
        await request(
          `${conversationPath(conversationId)}/messages${queryString(cursor ?? {})}`,
          { signal },
        ),
      ),
    send: async (input: NewMessageInput) =>
      readJson<SentMessage>(await request("/api/messages", jsonBody("POST", input))),
    accept: async (conversationId: string) =>
      readJson<Conversation>(
        await request(`${conversationPath(conversationId)}/accept`, { method: "POST" }),
      ),
    decline: async (conversationId: string) => {
      await request(conversationPath(conversationId), { method: "DELETE" });
    },
    markRead: async (conversationId: string) => {
      await request(`${conversationPath(conversationId)}/read`, { method: "POST" });
    },
    remove: async (messageId: string) => {
      await request(`/api/messages/${segment(messageId)}`, { method: "DELETE" });
    },
    react: async (messageId: string, emoji: ReactionEmoji) =>
      readJson<{ reactions: MessageReaction[] }>(
        await request(`/api/messages/${segment(messageId)}/reaction`, jsonBody("PUT", { emoji })),
      ),
    unreact: async (messageId: string) =>
      readJson<{ reactions: MessageReaction[] }>(
        await request(`/api/messages/${segment(messageId)}/reaction`, { method: "DELETE" }),
      ),
    settings: async ({ signal }: ApiCallOptions = {}) =>
      readJson<{ messagePolicy: MessagePolicy }>(
        await request("/api/messages/settings", { signal }),
      ),
    saveSettings: async (messagePolicy: MessagePolicy) =>
      readJson<{ messagePolicy: MessagePolicy }>(
        await request("/api/messages/settings", jsonBody("PUT", { messagePolicy })),
      ),
  };
}

