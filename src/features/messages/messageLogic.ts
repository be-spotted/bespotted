import type {
  Conversation,
  ConversationWith,
  DirectMessage,
  MessageCursor,
  UnreadMessages,
} from "../../lib/api/messagesApi";

export const MESSAGE_MAX_LENGTH = 1000;
export const THREAD_PAGE_SIZE = 50;

// Who a chat is with. A chat can open from a profile or a post before any
// conversation exists, so it is named by the person, not by a conversation.
export type ChatPerson = {
  userId: string;
  displayName: string;
  handle: string;
  avatarUrl?: string | null;
  avatarSmallUrl?: string | null;
};

// A post the next message answers.
export type ChatSpot = { id: string; caption: string };

export const personOf = (conversation: Conversation): ChatPerson => ({
  userId: conversation.otherUserId,
  displayName: conversation.otherDisplayName,
  handle: conversation.otherHandle,
  avatarUrl: conversation.otherAvatarUrl,
  ...(conversation.otherAvatarSmallUrl ? { avatarSmallUrl: conversation.otherAvatarSmallUrl } : {}),
});

// Oldest first, one row per id. A later list wins, so a refreshed page
// replaces what an older page said about the same message.
export const mergeMessages = (...lists: DirectMessage[][]): DirectMessage[] => {
  const byId = new Map<string, DirectMessage>();
  for (const list of lists) for (const message of list) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) =>
    a.createdAt === b.createdAt ? (a.id < b.id ? -1 : 1) : a.createdAt < b.createdAt ? -1 : 1,
  );
};

const isBefore = (a: DirectMessage, b: DirectMessage) =>
  a.createdAt === b.createdAt ? a.id < b.id : a.createdAt < b.createdAt;

// Whether a polled page continues what the chat already shows. A page that
// does not would leave a hole of unseen messages between the two.
export const continuesShown = (shown: DirectMessage[], page: DirectMessage[]) =>
  page.length > 0 && shown.some((message) => message.id === page[0].id);

// The chat keeps what it already shows and lays the freshly polled newest page
// over it. Inside the time the page covers, the page is the truth, so a message
// the other person deleted goes; anything older than the page stays, so a long
// chat does not lose its top when new messages push the page forward. A page
// that is the whole conversation, or that does not continue what is shown,
// replaces it: starting over is better than a hidden hole.
export const withNewestPage = (
  shown: DirectMessage[],
  page: DirectMessage[],
  pageSize: number,
): DirectMessage[] => {
  if (page.length < pageSize || !continuesShown(shown, page)) return page;
  return [...shown.filter((message) => isBefore(message, page[0])), ...page];
};

export const olderCursor = (messages: DirectMessage[]): MessageCursor | null =>
  messages[0] ? { before: messages[0].createdAt, beforeId: messages[0].id } : null;

export const badgeCount = (unread: UnreadMessages | undefined) =>
  (unread?.unread ?? 0) + (unread?.requests ?? 0);

// What the bottom of an open chat offers:
// `open` a composer, `first` a composer for a first message, `pending` a note
// that the person has to answer first, `request` accept or decline, `closed`
// nothing, because this person does not take messages.
// `unavailable`: the person is gone for this viewer (blocked or banned).
export type ChatMode = "open" | "first" | "pending" | "request" | "closed" | "unavailable";

export const chatMode = (state: ConversationWith | undefined): ChatMode | null => {
  if (!state) return null;
  if (!state.conversation) return state.canMessage ? "first" : "closed";
  if (state.conversation.state === "accepted") return "open";
  return state.conversation.state;
};

export const previewText = (conversation: Conversation, viewerId: string, you: string) =>
  conversation.lastMessageSenderId === viewerId
    ? `${you}: ${conversation.lastMessageBody}`
    : conversation.lastMessageBody;
