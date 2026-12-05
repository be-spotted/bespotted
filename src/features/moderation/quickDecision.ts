import type { AppLanguage } from "../../app/types";
import { SAFETY_COPY } from "../../i18n/copySafety";
import { canHideCaseTarget } from "./inboxModel";
import type { ModerationRule } from "./moderationRules";
import type {
  AutomatedModerationCase,
  ModerationAction,
  ModerationInboxItem,
  ModerationInboxTab,
  ModerationReport,
} from "./types";

export type QuickVerdict = "ok" | "notOk";

// What the two one-click buttons do for an item. A hide needs the rule the
// author is told; `rule: null` means none follows honestly from what the
// system knows, so the operator picks it.
export type QuickDecision =
  | { kind: "published"; targetType: "spot" | "reply"; ok: "dismiss" | "resolve"; rule: ModerationRule | null }
  | { kind: "held"; ok: "approve"; restores?: true };

// Audit notes for a decision taken without typing, kept in Polish like the
// rest of the operator records.
export const QUICK_NOTES: Record<QuickVerdict, string> = {
  ok: "Szybka decyzja operatora: w porządku",
  notOk: "Szybka decyzja operatora: narusza zasady",
};

const REPORT_REASON_RULES: Array<[keyof (typeof SAFETY_COPY)["pl"], ModerationRule]> = [
  ["reportReasonChildSafety", "child_safety"],
  ["reportReasonSpam", "spam"],
  ["reportReasonAbuse", "threats_harassment"],
  ["reportReasonPrivacy", "exposing_people"],
];

const LANGUAGES: AppLanguage[] = ["pl", "en"];

// "Fałszywe informacje", "Inne" and illegal content name no single rule.
export function reportRule(report: Pick<ModerationReport, "reason" | "illegal">): ModerationRule | null {
  if (report.illegal) return null;
  const reason = report.reason.trim();
  const match = REPORT_REASON_RULES.find(([key]) =>
    LANGUAGES.some((language) => SAFETY_COPY[language][key] === reason),
  );
  return match ? match[1] : null;
}

// Cases store no category. A model alert is the judge's threat or hate verdict
// (before 2026-11-10 also any classifier flag, mostly insults), so it maps to
// the threats and hate rule. A self-harm alert is usually a person in crisis,
// not encouragement, so the operator picks the rule.
export const caseRule = (item: Pick<AutomatedModerationCase, "source">): ModerationRule | null =>
  item.source === "model_alert" ? "threats_harassment" : null;

const HELD_SOURCES: AutomatedModerationCase["source"][] = [
  "held_for_review",
  "crisis_held",
  "moderation_unavailable",
  "automatic_block",
];

const isOpen = (status: string) => status === "pending" || status === "reviewing";

export function quickDecision(
  item: ModerationInboxItem,
  tab: ModerationInboxTab,
): QuickDecision | null {
  if (tab === "reports" && "targetType" in item && "status" in item && !("source" in item)) {
    if (!isOpen(item.status) || item.targetType === "user") return null;
    if (!item.targetExists || item.targetHidden) return null;
    return { kind: "published", targetType: item.targetType, ok: "dismiss", rule: reportRule(item) };
  }
  if (tab !== "automated" || !("source" in item) || !isOpen(item.status)) return null;
  if (item.source === "model_alert" || item.source === "self_harm_alert") {
    if (!canHideCaseTarget(item)) return null;
    if (item.subjectType !== "spot" && item.subjectType !== "reply") return null;
    return { kind: "published", targetType: item.subjectType, ok: "resolve", rule: caseRule(item) };
  }
  // A refused file was never stored, so it can only be confirmed.
  if (item.field === "media" || !HELD_SOURCES.includes(item.source)) return null;
  // The judge hid this post after publication: approving shows it again.
  return item.targetHidden ? { kind: "held", ok: "approve", restores: true } : { kind: "held", ok: "approve" };
}

export const quickAction = (decision: QuickDecision, verdict: QuickVerdict): ModerationAction =>
  verdict === "ok" ? decision.ok : decision.kind === "held" ? "confirm" : "hide";

export const quickNeedsClaim = (item: ModerationInboxItem) =>
  "status" in item && item.status === "pending";

export function quickLabels(decision: QuickDecision, copy: Record<string, string>) {
  if (decision.kind === "held") {
    return decision.restores
      ? { ok: copy.quickOkRestore, notOk: copy.quickNotOkHidden }
      : { ok: copy.quickOkHeld, notOk: copy.quickNotOkHeld };
  }
  return {
    ok: copy.quickOkPublished,
    notOk: decision.targetType === "reply" ? copy.quickNotOkReply : copy.quickNotOkSpot,
  };
}
