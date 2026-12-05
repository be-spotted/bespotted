export const queryKeys = {
  adminStatus: (userId: string) => ["admin-status", userId] as const,
  placeHubOverrides: ["place-hub-overrides"] as const,
  notifications: (userId: string) => ["notifications", userId] as const,
  followedPeople: (userId: string) => ["followed-people", userId] as const,
  messages: (userId: string) => ["messages", userId] as const,
  messagesUnread: (userId: string) => ["messages", userId, "unread"] as const,
  privacy: (userId: string) => ["privacy", userId] as const,
  scheduledSpots: (userId: string) => ["scheduled-spots", userId] as const,
  profileSearch: (viewer: string, phrase: string) => ["profile-search", viewer, phrase] as const,
  topReply: (viewer: string, spotId: string, repliesCount: number) =>
    ["top-reply", viewer, spotId, repliesCount] as const,
  mentionSearch: (viewer: string, phrase: string) => ["mention-search", viewer, phrase] as const,
};
