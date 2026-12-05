import type { AppLanguage, NotificationItem, Spot } from "../../../app/types";
import { isModerationRule, RULE_LABELS } from "../../moderation/moderationRules";
import {
  ACCOUNT_RESTORED_KIND,
  ACCOUNT_RESTRICTED_KIND,
  ACCOUNT_RESTRICTION_COPY,
  accountAppealUrl,
  accountRestrictionParts,
} from "../../moderation/accountRestrictionCopy";
import { CONTACT_EMAIL } from "../../../lib/configConstants";
import { formatDateTime, localeFor } from "../../../lib/dateFormat";
import { LOCALES } from "./moderationNoticeCopy";
import type { ModerationInboxTab } from "../../moderation/types";

export const NOTIFICATION_LIMIT = 40;

const OPERATOR_ALERT_TITLES = {
  pl: { feedback: "Nowy feedback", report: "Nowe zgłoszenie", held: "Wpis wymaga oceny" },
  en: { feedback: "New feedback", report: "New report", held: "A post needs review" },
} satisfies Record<AppLanguage, { feedback: string; report: string; held: string }>;

export const operatorAlertTitle = (kind: string, language: AppLanguage) =>
  OPERATOR_ALERT_TITLES[language][
    kind === "operator_feedback" ? "feedback" : kind === "operator_held" ? "held" : "report"
  ];

export function demoNotificationsFor(
  spots: Spot[],
  followingIds: ReadonlySet<string>,
  readAtById: ReadonlyMap<string, string | null | undefined>,
): NotificationItem[] {
  return spots
    .filter((spot) => !spot.mine && followingIds.has(spot.authorId))
    .slice(0, NOTIFICATION_LIMIT)
    .map((spot) => {
      const id = `demo-notification-${spot.id}`;
      return {
        id,
        kind: "followed_spot",
        actorId: spot.authorId,
        actorName: spot.authorName,
        actorAvatar: spot.authorAvatar,
        spotId: spot.id,
        createdAt: spot.createdAt,
        readAt: readAtById.get(id) ?? null,
        spot,
      };
    });
}

export const markAllRead = (
  items: NotificationItem[],
  readAt: string,
  spotId?: string,
  id?: string,
) =>
  items.map((item) =>
    item.readAt || (spotId && item.spotId !== spotId) || (id && item.id !== id)
      ? item
      : { ...item, readAt },
  );

// A clicked notification about a post marks every notification about that
// post, like opening it from a push. One without a post is marked by its id.
export const readTargetFor = (item: Pick<NotificationItem, "id" | "spotId">) =>
  item.spotId ? { spotId: item.spotId } : { id: item.id };

// Opening the panel marks everything read, so the badge drops at once. The rows
// that were unread then stay "new" until each one is opened, as in other
// social apps: the panel shows what was waiting, and a tapped row calms down.
export const unreadIdsOf = (items: NotificationItem[]): ReadonlySet<string> =>
  new Set(items.filter((item) => !item.readAt).map((item) => item.id));

/** The new ids left after opening `item`: it and the other rows about its post. */
export const withoutOpened = (
  fresh: ReadonlySet<string>,
  items: NotificationItem[],
  item: Pick<NotificationItem, "id" | "spotId">,
): ReadonlySet<string> => {
  const { spotId, id } = readTargetFor(item);
  const opened = items.filter((other) => (spotId ? other.spotId === spotId : other.id === id)).map((other) => other.id);
  if (!opened.some((key) => fresh.has(key)) && !fresh.has(item.id)) return fresh;
  const next = new Set(fresh);
  for (const key of [...opened, item.id]) next.delete(key);
  return next;
};

/** A row looks new while it is unread, or was unread when the panel opened and has not been opened. */
export const looksUnread = (item: Pick<NotificationItem, "id" | "readAt">, fresh: ReadonlySet<string>) =>
  !item.readAt || fresh.has(item.id);

// A row about a post is done once the post is opened, so it leaves the list.
// Notices and operator alerts have no post here and stay: they are read in place.
export const leavesListWhenOpened = (item: Pick<NotificationItem, "spot">) => !!item.spot;

export const withoutNotifications = (items: NotificationItem[], ids: ReadonlySet<string>) =>
  ids.size ? items.filter((item) => !ids.has(item.id)) : items;

export const unreadCount = (items: NotificationItem[]) =>
  items.filter((item) => !item.readAt).length;

export const operatorTabFor = (kind: string): ModerationInboxTab | null =>
  kind === "operator_report"
    ? "reports"
    : kind === "operator_feedback"
      ? "feedback"
      : kind === "operator_held"
        ? "automated"
        : null;

export const MODERATION_APPEAL_EMAIL = CONTACT_EMAIL;

export type ModerationNoticeText = {
  title: string;
  body: string;
  /** body as separate sentences (decision, ground, how it was found), for a structured view. */
  parts: string[];
  appeal?: { lead: string; tail: string };
  referenceLabel?: string;
  openPost?: string;
  /** The decision line already quotes the content, so no separate content line is needed. */
  quoted?: boolean;
};

const QUOTE_LIMIT = 40;

// The content a notice is about, short enough to sit inside its one line.
export const noticeQuote = (preview: string | null | undefined): string | null => {
  const text = preview?.replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length > QUOTE_LIMIT ? `${text.slice(0, QUOTE_LIMIT - 1).replace(/[\s,.;:]+$/, "")}…` : text;
};

// An approval whose window has passed asks nothing of the author any more.
const isSpentApproval = (item: Pick<NotificationItem, "kind" | "moderation">, now: number) => {
  const until = item.moderation?.validUntil;
  return item.kind === "moderation_approved" && !!until && Date.parse(until) < now;
};


export const MODERATION_KINDS = [
  "moderation_hidden",
  "moderation_restored",
  "moderation_approved",
  "report_outcome",
  ACCOUNT_RESTRICTED_KIND,
  ACCOUNT_RESTORED_KIND,
] as const;

export const isModerationNotification = (item: Pick<NotificationItem, "kind">) =>
  (MODERATION_KINDS as readonly string[]).includes(item.kind);

// The approval ends at an exact minute, so a date alone would over-promise.
// The one short form of an absolute moment: "11 lis, 10:30".
const formatDeadline = (iso: string, language: AppLanguage, now: number) => formatDateTime(iso, localeFor(language), now);

// DSA Art. 17: what was hidden, the ground, how it was found and that a person
// decided. Notices from before the rule was stored keep the general sentence.
function hiddenParts(info: NotificationItem["moderation"], reply: boolean, language: AppLanguage) {
  const copy = LOCALES[language];
  const rule = info?.rule;
  if (!isModerationRule(rule)) return [reply ? copy.hiddenReply : copy.hiddenSpot];
  const ground =
    rule === "illegal_content" && info?.legalBasis
      ? copy.illegalGround(info.legalBasis)
      : copy.ruleGround(RULE_LABELS[language][rule]);
  const found = info?.automatedDetection ? copy.foundByAlert : copy.foundByReport;
  return [reply ? copy.hiddenReplyStated : copy.hiddenSpotStated, ground, found];
}

const textOf = (
  title: string,
  parts: string[],
  extra: Omit<ModerationNoticeText, "title" | "body" | "parts"> = {},
): ModerationNoticeText => ({ title, body: parts.join(" "), parts, ...extra });

export function moderationNoticeText(
  item: Pick<NotificationItem, "kind" | "moderation">,
  language: AppLanguage,
  now: number = Date.now(),
): ModerationNoticeText | null {
  const copy = LOCALES[language];
  const info = item.moderation;
  const reply = info?.targetType === "reply";
  switch (item.kind) {
    case "moderation_hidden":
      return textOf(reply ? copy.hiddenTitleReply : copy.hiddenTitleSpot, hiddenParts(info, reply, language), {
        appeal: { lead: copy.appealLead, tail: copy.appealTail },
        referenceLabel: info?.reference ? copy.referenceLabel : undefined,
      });
    case "moderation_restored": {
      const restored = reply ? copy.restoredReply : copy.restoredSpot;
      return textOf(restored.title, [restored.body], { openPost: info?.spotId ? copy.openPost : undefined });
    }
    case "moderation_approved": {
      const until = info?.validUntil;
      const quote = noticeQuote(info?.preview);
      const open = info?.canRetry !== false && !!until && Date.parse(until) >= now;
      let body = copy.approvedPlain;
      if (info?.canRetry === false) body = copy.approvedGone;
      else if (until && !open) body = copy.approvedExpired(formatDeadline(until, language, now));
      else if (until && quote) body = copy.approvedQuoted(quote, formatDeadline(until, language, now), info?.samePost === true);
      else if (until) body = copy.approved(formatDeadline(until, language, now), info?.samePost === true);
      return textOf(copy.approvedTitle, [body], { quoted: open && !!quote });
    }
    // The outcome and what it is about lead, so a cut line keeps them; a
    // notice without the quoted text names the kind of content instead.
    case "report_outcome": {
      const quote = noticeQuote(info?.preview);
      const target = info?.targetType === "reply" || info?.targetType === "user" ? info.targetType : "spot";
      const quotable = !!quote && target !== "user";
      if (info?.outcome === "dismissed") {
        const decision = quote && quotable ? copy.outcomeDismissedQuoted(quote) : copy.outcomeDismissed[target];
        return textOf(copy.outcomeTitle, [decision, copy.outcomeReviewed], {
          appeal: { lead: copy.outcomeAppealLead, tail: copy.outcomeAppealTail },
          referenceLabel: info.reference ? copy.reportReferenceLabel : undefined,
          quoted: quotable,
        });
      }
      const decision = quote && quotable ? copy.outcomeActionedQuoted[target](quote) : copy.outcomeActioned[target];
      return textOf(copy.outcomeTitle, [decision, copy.outcomeReviewed], { quoted: quotable });
    }
    case ACCOUNT_RESTRICTED_KIND: {
      const account = ACCOUNT_RESTRICTION_COPY[language];
      return textOf(account.title, accountRestrictionParts(info ?? {}, language), {
        appeal: { lead: account.appealLead, tail: account.appealTail },
        referenceLabel: info?.reference ? account.referenceLabel : undefined,
      });
    }
    case ACCOUNT_RESTORED_KIND: {
      const account = ACCOUNT_RESTRICTION_COPY[language];
      return textOf(account.restoredTitle, [account.restoredBody]);
    }
    default:
      return null;
  }
}

export const moderationAppealUrl = (
  item: Pick<NotificationItem, "moderation"> & Partial<Pick<NotificationItem, "kind">>,
  language: AppLanguage,
) => {
  const reference = item.moderation?.reference;
  if (item.kind === ACCOUNT_RESTRICTED_KIND) {
    return accountAppealUrl(MODERATION_APPEAL_EMAIL, reference, language);
  }
  const label =
    item.kind === "report_outcome" ? LOCALES[language].reportSubject : LOCALES[language].subject;
  const subject = reference ? `${label}: ${reference}` : "";
  return `mailto:${MODERATION_APPEAL_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`;
};

export const isOperatorNotification = (item: Pick<NotificationItem, "kind">) =>
  operatorTabFor(item.kind) !== null;

// Operator alerts and moderation notices have no spot. Any other kind without
// a spot is from a newer server than this app understands, so it is dropped
// instead of rendered.
export const renderableNotifications = (
  items: NotificationItem[],
  spotIsActive: (spot: Spot) => boolean,
  now: number = Date.now(),
) =>
  items.filter((item) =>
    item.spot
      ? spotIsActive(item.spot)
      : isOperatorNotification(item) || (isModerationNotification(item) && !isSpentApproval(item, now)),
  );
