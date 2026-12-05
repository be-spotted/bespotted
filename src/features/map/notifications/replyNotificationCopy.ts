import type { AppLanguage, NotificationItem } from "../../../app/types";

export const REPLY_NOTIFICATION_KIND = "reply";

const REPLY_COPY = {
  pl: { post: "Odpowiada na Twój wpis", comment: "Odpowiada na Twoją odpowiedź" },
  en: { post: "Replied to your post", comment: "Replied to your reply" },
} satisfies Record<AppLanguage, { post: string; comment: string }>;

/** The line under the writer's name: a reply to my post or to my reply. */
export const replyNotificationText = (item: NotificationItem, language: AppLanguage) =>
  REPLY_COPY[language][item.spot?.mine ? "post" : "comment"];
