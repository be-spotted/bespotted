import type {
  ModerationInboxItem,
  ModerationInboxTab,
  ModerationReport,
} from "@shared/features/moderation/types";
import { isModerationRule, RULE_LABELS } from "@shared/features/moderation/moderationRules";
import { spotWebLinkFor } from "@shared/lib/deepLinks";

import { formatDate, type Copy } from "../copy";

export type ItemFact = { label: string; value: string };
export type ItemLink = { label: string; href: string };

type ReportRow = ModerationReport & { targetCreatedAt?: string | null };

const isReport = (item: ModerationInboxItem): item is ReportRow =>
  "targetType" in item && "targetExists" in item && !("source" in item);

const hiddenWord = (hidden: boolean | undefined, copy: Copy) =>
  hidden ? copy.factHiddenYes : copy.factHiddenNo;

// Identifiers are shown as the API returns them, so a deleted account stays a
// `deleted-account:` placeholder and the reporter is never shown.
export function itemFacts(item: ModerationInboxItem, tab: ModerationInboxTab, copy: Copy): ItemFact[] {
  const facts: Array<ItemFact | null> = [];
  if (tab === "reports" && isReport(item)) {
    const posted = item.targetCreatedAt;
    facts.push(
      { label: copy.factTargetType, value: item.targetType },
      { label: copy.factTargetId, value: item.targetId },
      item.targetAuthorId ? { label: copy.factAuthor, value: item.targetAuthorId } : null,
      posted ? { label: copy.factPostedAt, value: formatDate(posted) } : null,
      item.targetExists && item.targetType !== "user" ? { label: copy.factHiddenNow, value: hiddenWord(item.targetHidden, copy) } : null,
      { label: copy.factReportId, value: item.id },
    );
  } else if (tab === "automated" && "source" in item) {
    facts.push(
      { label: copy.factTargetType, value: item.subjectType },
      item.field ? { label: copy.factField, value: item.field } : null,
      { label: copy.factAuthor, value: item.actorUserId },
      item.targetId ? { label: copy.factTargetId, value: item.targetId } : null,
      item.targetHeld
        ? { label: copy.factHiddenNow, value: copy.factHeldUnpublished }
        : item.targetId && item.targetExists
          ? { label: copy.factHiddenNow, value: hiddenWord(item.targetHidden, copy) }
          : null,
      { label: copy.factCaseId, value: item.id },
    );
  } else if (tab === "hidden" && "hiddenAt" in item) {
    facts.push(
      { label: copy.factTargetType, value: item.targetType },
      { label: copy.factTargetId, value: item.targetId },
      { label: copy.factAuthor, value: item.authorId },
      { label: copy.factReviewerNote, value: item.reviewerNote },
      item.reportId ? { label: copy.factReportId, value: item.reportId } : null,
      item.caseId ? { label: copy.factCaseId, value: item.caseId } : null,
    );
  } else if (tab === "restricted" && "restrictedAt" in item) {
    facts.push(
      { label: copy.factAccount, value: item.userId },
      { label: copy.factKind, value: item.kind === "shadow" ? copy.accountShadowed : copy.accountRestricted },
      item.kind === "shadow"
        ? null
        : {
            label: copy.quickRule,
            value: isModerationRule(item.rule) ? RULE_LABELS.pl[item.rule] : copy.factRuleMissing,
          },
      item.legalBasis ? { label: copy.legalBasis, value: item.legalBasis } : null,
      { label: copy.factDecisionId, value: item.actionId },
      item.reportId ? { label: copy.factReportId, value: item.reportId } : null,
    );
  } else if ("category" in item) {
    // Category and app version are already in the line under the message.
    facts.push({ label: copy.factAuthor, value: item.userId });
  }
  return facts.filter((fact): fact is ItemFact => fact !== null && fact.value !== "");
}

// The web app has a public page per spot only; replies and profiles have none.
export function itemLinks(item: ModerationInboxItem, tab: ModerationInboxTab, copy: Copy): ItemLink[] {
  const spotId =
    tab === "reports" && isReport(item) && item.targetType === "spot" && item.targetExists
      ? item.targetId
      : tab === "automated" && "source" in item && item.subjectType === "spot" && item.targetExists
        ? item.targetId
        : tab === "hidden" && "hiddenAt" in item && item.targetType === "spot"
          ? item.targetId
          : null;
  return spotId ? [{ label: copy.openPost, href: spotWebLinkFor(spotId) }] : [];
}
