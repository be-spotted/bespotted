import type { ModerationRule } from "./moderationRules";

export type ModerationInboxTab =
  | "reports"
  | "automated"
  | "hidden"
  | "restricted"
  | "feedback";

export type ModerationReport = {
  id: string;
  targetType: "spot" | "reply" | "user";
  targetId: string;
  reason: string;
  status: "pending" | "reviewing" | "actioned" | "dismissed";
  createdAt: string;
  targetContent?: string | null;
  targetMediaUrl?: string | null;
  targetAuthorId?: string | null;
  targetExists: boolean;
  targetHidden: boolean;
  targetAuthorRestricted?: boolean;
  targetAuthorShadowed?: boolean;
  details?: string | null;
  illegal?: boolean;
};

export type AutomatedModerationCase = {
  id: string;
  actorUserId: string;
  subjectType: string;
  subjectId?: string | null;
  field?: string | null;
  content: string;
  source:
    | "automatic_block"
    | "moderation_unavailable"
    | "held_for_review"
    | "self_harm_alert"
    | "model_alert"
    | "crisis_held";
  status: "pending" | "reviewing" | "approved" | "confirmed";
  createdAt: string;
  targetId?: string | null;
  targetExists?: boolean;
  targetHidden?: boolean;
  /** An anonymous post held unpublished for the moderation judge. */
  targetHeld?: boolean;
};

export type HiddenModerationItem = {
  actionId: string;
  reportId?: string | null;
  caseId?: string | null;
  targetType: "spot" | "reply";
  targetId: string;
  content: string;
  mediaUrl?: string | null;
  authorId: string;
  reportReason?: string | null;
  caseSource?: AutomatedModerationCase["source"] | null;
  reviewerNote: string;
  authorNotified?: boolean;
  hiddenAt: string;
};

export type RestrictedAccountItem = {
  actionId: string;
  userId: string;
  reportId?: string | null;
  targetType?: "spot" | "reply" | "user" | null;
  kind?: RestrictionKind;
  reason: string;
  note: string;
  rule?: ModerationRule | null;
  legalBasis?: string | null;
  restrictedAt: string;
};

export type OperatorFeedbackItem = {
  id: string;
  userId: string;
  category: "bug" | "idea" | "other";
  message: string;
  appVersion?: string | null;
  status: "pending" | "reviewing" | "resolved" | "dismissed";
  createdAt: string;
};

export type ModerationInboxItem =
  | ModerationReport
  | AutomatedModerationCase
  | HiddenModerationItem
  | RestrictedAccountItem
  | OperatorFeedbackItem;

export type ModerationAction =
  | "claim"
  | "dismiss"
  | "hide"
  | "approve"
  | "confirm"
  | "restore"
  | "resolve"
  | "ban"
  | "unban";

// A shadowban is for spam only: the author is not told (DSA article 17(1)).
export type RestrictionKind = "ban" | "shadow";

// A ban states the Terms rule like a hide; a shadowban needs none.
export type AccountBanInput = {
  reason: string;
  note: string;
  kind?: RestrictionKind;
  rule?: ModerationRule;
  legalBasis?: string;
};
