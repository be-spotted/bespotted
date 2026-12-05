import type { AdminApi } from "../../lib/api/adminApi";
import { hideGroundPayload, type HideGround } from "./moderationRules";
import {
  QUICK_NOTES,
  quickAction,
  quickNeedsClaim,
  type QuickDecision,
  type QuickVerdict,
} from "./quickDecision";
import type {
  AccountBanInput,
  ModerationAction,
  ModerationInboxItem,
  ModerationInboxTab,
  RestrictionKind,
} from "./types";

export type ModerationReviewInput = {
  tab: ModerationInboxTab;
  item: ModerationInboxItem;
  action: ModerationAction;
  note: string;
  reason?: string;
  notifyAuthor?: boolean;
  ground?: HideGround;
  kind?: RestrictionKind;
};

const banInput = (reason: string | undefined, note: string): AccountBanInput => ({
  reason: (reason ?? "").trim(),
  note,
});

export async function reviewModerationItemRequest(
  admin: AdminApi,
  { tab, item, action, note, reason, notifyAuthor = true, ground, kind }: ModerationReviewInput,
) {
  const hideGround = ground ? hideGroundPayload(ground) : {};
  const notify = notifyAuthor ? {} : { notifyAuthor: false as const };
  if (tab === "reports" && "targetExists" in item && !("source" in item)) {
    if (action === "ban") {
      await admin.banReportAuthor(item.id, {
        ...banInput(reason, note),
        ...(kind ? { kind } : {}),
        ...(ground && kind !== "shadow" ? hideGroundPayload(ground) : {}),
      });
    } else if (action === "unban") {
      if (!item.targetAuthorId) throw new Error("missing_author");
      await admin.restoreAccount(item.targetAuthorId, banInput(reason, note));
    } else {
      await admin.reviewReport(
        item.id,
        action === "claim"
          ? { status: "reviewing" }
          : action === "hide"
            ? {
                status: "actioned",
                action: "hide_target",
                note,
                ...hideGround,
                ...notify,
              }
            : { status: "dismissed", note },
      );
    }
  } else if (tab === "automated" && "source" in item && action === "hide") {
    await admin.hideCaseTarget(item.id, { note, ...hideGround, ...notify });
  } else if (tab === "automated" && "source" in item) {
    const status =
      action === "claim" ? "reviewing" : action === "approve" ? "approved" : "confirmed";
    await admin.reviewCase(item.id, { status, ...(note ? { note } : {}) });
  } else if (tab === "hidden" && "actionId" in item && "targetId" in item) {
    await admin.restoreTarget({
      targetType: item.targetType,
      targetId: item.targetId,
      note,
    });
  } else if (tab === "restricted" && "restrictedAt" in item) {
    await admin.restoreAccount(item.userId, banInput(reason, note));
  } else if (tab === "feedback" && "category" in item) {
    const status =
      action === "claim" ? "reviewing" : action === "resolve" ? "resolved" : "dismissed";
    await admin.reviewFeedback(item.id, { status, ...(note ? { note } : {}) });
  } else {
    throw new Error(`No ${action} request for this ${tab} item.`);
  }
}

export type QuickDecisionInput = {
  tab: ModerationInboxTab;
  item: ModerationInboxItem;
  decision: QuickDecision;
  verdict: QuickVerdict;
  ground?: HideGround;
};

// One click: claim a new item, then decide it with the fixed quick note. A
// 409 from either step means the item changed meanwhile.
export async function quickDecisionRequest(
  admin: AdminApi,
  { tab, item, decision, verdict, ground }: QuickDecisionInput,
) {
  const action = quickAction(decision, verdict);
  if (action === "hide" && !ground) throw new Error("missing_rule");
  if (quickNeedsClaim(item)) {
    await reviewModerationItemRequest(admin, { tab, item, action: "claim", note: "" });
  }
  await reviewModerationItemRequest(admin, { tab, item, action, note: QUICK_NOTES[verdict], ground });
}
