import type { AppLanguage, NotificationItem } from "../../app/types";
import { COPY } from "../../i18n/copy";
import { MENTION_COPY } from "../../i18n/mentionCopy";
import { eventReminderText, eventReminderTitle, isEventReminder } from "../map/notifications/eventReminderCopy";
import { isModerationNotification, operatorAlertTitle, operatorTabFor } from "../map/notifications/notificationInbox";
import { LIKE_NOTIFICATION_KIND, likeNotificationText } from "../map/notifications/likeNotificationCopy";
import { REPLY_NOTIFICATION_KIND, replyNotificationText } from "../map/notifications/replyNotificationCopy";

export type NotificationGlyph =
  | "eye-off-outline"
  | "eye-check-outline"
  | "shield-alert-outline"
  | "flag-outline"
  | "check-circle-outline"
  | "calendar-clock-outline"
  | "incognito";

const anonymousMention = (item: NotificationItem) => item.kind === "mention" && !item.actorId;

const anonymousNotification = (item: NotificationItem) =>
  (item.kind === "followed_spot" && !!item.spot?.isAnonymous) || anonymousMention(item);

// webapp/src/features/settings/NotificationsSheet.tsx: one glyph per kind of
// notice: hidden, restored, a decision on your account, the outcome of your
// report, an approved text.
const moderationGlyph = (kind: string): NotificationGlyph =>
  kind === "moderation_hidden"
    ? "eye-off-outline"
    : kind === "moderation_restored"
      ? "eye-check-outline"
      : kind === "account_restricted"
        ? "shield-alert-outline"
        : kind === "report_outcome"
          ? "flag-outline"
          : "check-circle-outline";

// A person's notice shows their picture (null here); every other kind one glyph.
export const notificationGlyph = (item: NotificationItem): NotificationGlyph | null =>
  isModerationNotification(item)
    ? moderationGlyph(item.kind)
    : operatorTabFor(item.kind)
      ? "shield-alert-outline"
      : isEventReminder(item)
        ? "calendar-clock-outline"
        : anonymousNotification(item)
          ? "incognito"
          : null;

// The bold title and the kind in muted text after it, as on the web.
export function notificationHeadline(
  item: NotificationItem,
  language: AppLanguage,
  now: number,
): { actor: string; kind: string } {
  const t = COPY[language];
  if (operatorTabFor(item.kind)) return { actor: operatorAlertTitle(item.kind, language), kind: "" };
  if (isEventReminder(item)) return { actor: eventReminderTitle(language), kind: eventReminderText(item, language, now) };
  if (item.kind === REPLY_NOTIFICATION_KIND) return { actor: item.actorName, kind: replyNotificationText(item, language) };
  if (item.kind === LIKE_NOTIFICATION_KIND) return { actor: item.actorName, kind: likeNotificationText(item, language) };
  if (item.kind !== "mention") return { actor: item.actorName, kind: t.newFollowedPost };
  return anonymousMention(item)
    ? { actor: t.anonymousPost, kind: MENTION_COPY[language].anonymous }
    : { actor: item.actorName, kind: MENTION_COPY[language].mentioned };
}
