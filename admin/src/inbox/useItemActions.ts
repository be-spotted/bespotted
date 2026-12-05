import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { HideGround } from "@shared/features/moderation/moderationRules";
import { QUICK_NOTES, quickNeedsClaim, type QuickDecision, type QuickVerdict } from "@shared/features/moderation/quickDecision";
import {
  quickDecisionRequest,
  reviewModerationItemRequest,
  type ModerationReviewInput,
} from "@shared/features/moderation/reviewModerationItem";
import type { ModerationInboxItem, ModerationInboxTab } from "@shared/features/moderation/types";
import type { AdminApi } from "@shared/lib/api/adminApi";
import { ApiRequestError } from "@shared/lib/api/ApiRequestError";

import { COPY } from "../copy";
import { queueKey } from "./queueQuery";

export type ReviewDraft = Omit<ModerationReviewInput, "tab" | "item">;

// The server's own text is the most useful thing to show: it says which
// transition was refused or which field was wrong.
export function actionErrorText(error: unknown) {
  if (error instanceof ApiRequestError && error.message.trim()) return error.message;
  if (error instanceof Error && error.message === "missing_rule") return COPY.missingRule;
  if (error instanceof Error && error.message === "missing_author") return COPY.missingAuthor;
  return COPY.actionFailed;
}

export function useItemActions(admin: AdminApi, userId: string) {
  const queryClient = useQueryClient();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [notice, setNotice] = useState<string | null>(null);
  const [lastFailure, setLastFailure] = useState<{ id: string; text: string } | null>(null);

  const reloadQueues = () => queryClient.invalidateQueries({ queryKey: queueKey(userId) });

  const run = async (id: string, work: () => Promise<void>, savedText: string) => {
    if (pendingId) return false;
    setPendingId(id);
    setNotice(null);
    setLastFailure(null);
    setErrors((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
    try {
      await work();
      setNotice(savedText);
      await reloadQueues();
      return true;
    } catch (error) {
      const text = actionErrorText(error);
      setErrors((prev) => new Map(prev).set(id, text));
      setLastFailure({ id, text });
      // A claim may have gone through before the decision failed.
      void reloadQueues();
      return false;
    } finally {
      setPendingId(null);
    }
  };

  const review = (tab: ModerationInboxTab, item: ModerationInboxItem, id: string, draft: ReviewDraft) =>
    run(id, () => reviewModerationItemRequest(admin, { ...draft, tab, item }), COPY.saved);

  const quick = (
    tab: ModerationInboxTab,
    item: ModerationInboxItem,
    id: string,
    decision: QuickDecision,
    verdict: QuickVerdict,
    ground?: HideGround,
  ) => {
    const saved =
      verdict === "ok"
        ? COPY.quickSavedOk
        : decision.kind === "held"
          ? COPY.quickSavedHeld
          : COPY.quickSavedHidden;
    return run(id, () => quickDecisionRequest(admin, { tab, item, decision, verdict, ground }), saved);
  };

  // One click on an opinion: claim it when new, then close it as done.
  const resolveFeedback = (item: ModerationInboxItem, id: string) =>
    run(id, async () => {
      if (quickNeedsClaim(item)) await reviewModerationItemRequest(admin, { tab: "feedback", item, action: "claim", note: "" });
      await reviewModerationItemRequest(admin, { tab: "feedback", item, action: "resolve", note: QUICK_NOTES.ok });
    }, COPY.quickSavedOk);

  return { pendingId, errors, lastFailure, notice, review, quick, resolveFeedback };
}

export type ItemActions = ReturnType<typeof useItemActions>;
