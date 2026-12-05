import type { Reply, Spot } from "@shared/app/types";
import { RULE_LABELS, type ModerationRule } from "@shared/features/moderation/moderationRules";
import type { HiddenModerationItem } from "@shared/features/moderation/types";
import type { AdminContentHidden, AdminReply, AdminSpot } from "@shared/lib/api/types";

import { formatDate, type Copy } from "../copy";
import type { ItemFact } from "../inbox/itemFacts";

const compact = (facts: Array<ItemFact | null | false>) => facts.filter((fact): fact is ItemFact => !!fact);

// The spot read blanks the author id of an anonymous post for everyone,
// the operator included; hide and ban still reach the author on the server.
export const spotFacts = (spot: Spot, copy: Copy): ItemFact[] =>
  compact([
    { label: copy.factTargetId, value: spot.id },
    { label: copy.factAuthor, value: spot.authorId || copy.actionsAuthorAnonymous },
    !!spot.authorId && { label: copy.actionsAuthorName, value: spot.authorName },
    spot.authorShadowed === true && { label: copy.factKind, value: copy.actionsShadowed },
    { label: copy.factPostedAt, value: formatDate(spot.createdAt) },
    { label: copy.actionsSource, value: copy.actionsSourceVisible },
  ]);

export const replyFacts = (reply: Reply, copy: Copy): ItemFact[] =>
  compact([
    { label: copy.factTargetId, value: reply.id },
    { label: copy.factAuthor, value: reply.authorId },
    { label: copy.actionsAuthorName, value: reply.authorName },
    reply.authorShadowed === true && { label: copy.factKind, value: copy.actionsShadowed },
    { label: copy.factPostedAt, value: formatDate(reply.createdAt) },
  ]);

export const hiddenFacts = (item: HiddenModerationItem, copy: Copy): ItemFact[] =>
  compact([
    { label: copy.factTargetId, value: item.targetId },
    { label: copy.factAuthor, value: item.authorId },
    { label: copy.factReviewerNote, value: item.reviewerNote },
    { label: copy.actionsHiddenAt, value: formatDate(item.hiddenAt) },
    !!item.reportId && { label: copy.factReportId, value: item.reportId },
    !!item.caseId && { label: copy.factCaseId, value: item.caseId },
    { label: copy.actionsSource, value: copy.actionsSourceHidden },
  ]);

type AdminAuthor = Pick<AdminSpot, "authorId" | "authorHandle" | "authorName" | "authorRestricted" | "authorShadowed">;

// The admin read gives an anonymous post's account id, as the queues do, but
// never its handle or name.
const adminAuthorFacts = (content: AdminAuthor, copy: Copy) => [
  { label: copy.factAuthor, value: content.authorId },
  !!content.authorHandle && { label: copy.actionsAuthorHandle, value: `@${content.authorHandle}` },
  !!content.authorName && { label: copy.actionsAuthorName, value: content.authorName },
  (content.authorRestricted || content.authorShadowed) && {
    label: copy.actionsAuthorAccount,
    value: content.authorRestricted ? copy.accountRestricted : copy.actionsShadowed,
  },
];

const ruleLabel = (rule: string) => RULE_LABELS.pl[rule as ModerationRule] ?? rule;

const adminHiddenFacts = (hidden: AdminContentHidden | null | undefined, ownId: string, copy: Copy) =>
  hidden
    ? [
        { label: copy.actionsHiddenAt, value: formatDate(hidden.hiddenAt) },
        hidden.targetId !== ownId && {
          label: copy.actionsHiddenWith,
          value: `${hidden.targetType === "spot" ? copy.actionsTypeSpot : copy.actionsTypeReply} ${hidden.targetId}`,
        },
        !!hidden.rule && { label: copy.actionsHiddenRule, value: ruleLabel(hidden.rule) },
        !!hidden.legalBasis && { label: copy.actionsHiddenLegalBasis, value: hidden.legalBasis },
        { label: copy.factReviewerNote, value: hidden.reviewerNote },
        !!hidden.reportId && { label: copy.factReportId, value: hidden.reportId },
        !!hidden.reportReason && { label: copy.actionsHiddenReportReason, value: hidden.reportReason },
        !!hidden.caseId && { label: copy.factCaseId, value: hidden.caseId },
        !!hidden.caseSource && { label: copy.actionsHiddenCaseSource, value: hidden.caseSource },
      ]
    : [];

export const adminSpotFacts = (spot: AdminSpot, copy: Copy): ItemFact[] =>
  compact([
    { label: copy.factTargetId, value: spot.id },
    ...adminAuthorFacts(spot, copy),
    spot.isAnonymous && { label: copy.actionsAnonymous, value: copy.actionsAnonymousYes },
    {
      label: copy.actionsVisibility,
      value: spot.visibility === "followers" ? copy.actionsVisibilityFollowers : copy.actionsVisibilityPublic,
    },
    { label: copy.factPostedAt, value: formatDate(spot.createdAt) },
    { label: copy.actionsExpiresAt, value: formatDate(spot.expiresAt) },
    ...adminHiddenFacts(spot.hidden, spot.id, copy),
    { label: copy.actionsSource, value: copy.actionsSourceAdmin },
  ]);

export const adminReplyFacts = (reply: AdminReply, copy: Copy): ItemFact[] =>
  compact([
    { label: copy.factTargetId, value: reply.id },
    ...adminAuthorFacts(reply, copy),
    { label: copy.factPostedAt, value: formatDate(reply.createdAt) },
    !!reply.editedAt && { label: copy.actionsEditedAt, value: formatDate(reply.editedAt) },
    !!reply.parentReplyId && { label: copy.actionsParentReply, value: reply.parentReplyId },
    ...adminHiddenFacts(reply.hidden, reply.id, copy),
    { label: copy.actionsSource, value: copy.actionsSourceAdmin },
  ]);
