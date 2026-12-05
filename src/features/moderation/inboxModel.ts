import type {
  AutomatedModerationCase,
  ModerationAction,
  ModerationInboxItem,
  ModerationInboxTab,
} from "./types";

type Copy = Record<string, string>;
type CaseSource = AutomatedModerationCase["source"];

const PUBLISHED_ALERTS: CaseSource[] = ["self_harm_alert", "model_alert"];

const SOURCE_COPY: Record<CaseSource, string> = {
  automatic_block: "blocked",
  moderation_unavailable: "unavailable",
  held_for_review: "unavailable",
  self_harm_alert: "selfHarm",
  model_alert: "modelAlert",
  crisis_held: "crisisHeld",
};

export const INBOX_TABS: ModerationInboxTab[] = ["reports", "automated", "hidden", "feedback"];

export const inboxTabs = (canBanAccounts: boolean): ModerationInboxTab[] =>
  canBanAccounts
    ? [...INBOX_TABS.slice(0, 3), "restricted", ...INBOX_TABS.slice(3)]
    : INBOX_TABS;

export const tabLabel = (tab: ModerationInboxTab, copy: Copy) =>
  copy[tab === "feedback" ? "inboxFeedback" : tab];

export function availableActions(
  item: ModerationInboxItem,
  tab: ModerationInboxTab,
  canBanAccounts = false,
): ModerationAction[] {
  if (tab === "hidden") return ["restore"];
  if (tab === "restricted") return canBanAccounts ? ["unban"] : [];
  if (!("status" in item) || item.status === "pending") return ["claim"];
  if (tab === "reports") {
    const report = "targetType" in item ? item : null;
    const base: ModerationAction[] =
      report && report.targetType !== "user" && report.targetExists
        ? ["hide", "dismiss"]
        : ["dismiss"];
    if (canBanAccounts && report?.targetExists && item.status === "reviewing") {
      return [...base, report.targetAuthorRestricted ? "unban" : "ban"];
    }
    return base;
  }
  if (tab === "automated" && "source" in item) {
    const hide: ModerationAction[] = canHideCaseTarget(item) ? ["hide"] : [];
    if (PUBLISHED_ALERTS.includes(item.source)) return [...hide, "resolve"];
    return item.field === "media" ? ["confirm"] : [...hide, "approve", "confirm"];
  }
  return ["resolve", "dismiss"];
}

// A published alert points at the spot or reply it let through.
export const canHideCaseTarget = (item: AutomatedModerationCase) =>
  Boolean(item.targetId) && item.targetExists === true && item.targetHidden !== true;

export const isAccountAction = (action: ModerationAction) =>
  action === "ban" || action === "unban";

export const itemId = (item: ModerationInboxItem) => ("id" in item ? item.id : item.actionId);

export const itemDate = (item: ModerationInboxItem) => {
  if ("createdAt" in item) return item.createdAt;
  if ("restrictedAt" in item) return item.restrictedAt;
  return item.hiddenAt;
};

export const itemMedia = (item: ModerationInboxItem) =>
  "targetMediaUrl" in item ? item.targetMediaUrl : "mediaUrl" in item ? item.mediaUrl : null;

export const itemContent = (item: ModerationInboxItem, copy: Copy) => {
  if ("targetContent" in item) return item.targetContent || copy.targetMissing;
  if ("message" in item) return item.message;
  if ("content" in item) return item.content;
  if ("restrictedAt" in item) return item.reason;
  return copy.targetMissing;
};

// The reporter's own explanation, shown to the operator as it was written.
export const itemDetails = (item: ModerationInboxItem, copy: Copy) =>
  "details" in item && item.details ? `${copy.reportDetails}: ${item.details}` : null;

export const itemStatus = (item: ModerationInboxItem, copy: Copy) => {
  if ("restrictedAt" in item) {
    return item.kind === "shadow" ? copy.accountShadowed : copy.accountRestricted;
  }
  if (!("status" in item)) return copy.hidden;
  if (item.status === "pending") return copy.pending;
  if (item.status === "reviewing") return copy.reviewing;
  return item.status;
};

export const itemContext = (item: ModerationInboxItem, tab: ModerationInboxTab, copy: Copy) => {
  if (tab === "reports" && "reason" in item) {
    const base = `${copy.reportReason}: ${item.reason} · ${item.targetType}`;
    return "illegal" in item && item.illegal ? `${base} · ${copy.illegalReport}` : base;
  }
  if (tab === "automated" && "source" in item) {
    const base = `${item.subjectType} · ${item.field ?? "content"} · ${copy[SOURCE_COPY[item.source]]}`;
    return item.targetHidden && item.status !== "confirmed" ? `${base} · ${copy.hidden}` : base;
  }
  if (tab === "hidden" && "hiddenAt" in item) {
    const why = item.reportReason
      ? `${copy.reportReason}: ${item.reportReason}`
      : item.caseSource
        ? copy[SOURCE_COPY[item.caseSource]]
        : null;
    const base = why ? `${why} · ${item.targetType}` : item.targetType;
    return item.authorNotified === false ? `${base} · ${copy.authorNotNotified}` : base;
  }
  if (tab === "restricted" && "restrictedAt" in item) {
    return `${copy.operatorNote}: ${item.note}${item.targetType ? ` · ${item.targetType}` : ""}`;
  }
  if ("category" in item) return `${item.category} · v${item.appVersion ?? "?"}`;
  return "";
};
