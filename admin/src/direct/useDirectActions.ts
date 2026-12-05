import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { hideGroundPayload, type HideGround } from "@shared/features/moderation/moderationRules";
import type { AccountBanInput } from "@shared/features/moderation/types";
import type { AdminApi } from "@shared/lib/api/adminApi";

import { COPY } from "../copy";
import { actionErrorText } from "../inbox/useItemActions";
import { queueKey } from "../inbox/queueQuery";
import type { TargetType } from "./targetInput";
import { directTargetKey } from "./useDirectTarget";

export type DirectTarget = { targetType: TargetType; targetId: string };
export type HideDraft = { note: string; ground: HideGround; notifyAuthor: boolean };

const targetKey = (target: DirectTarget) => `${target.targetType}:${target.targetId}`;

// The same routes as the web app's hide and ban on an open post, plus the
// restore the hidden queue uses.
export function useDirectActions(admin: AdminApi, userId: string) {
  const queryClient = useQueryClient();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [result, setResult] = useState<{ key: string; ok: boolean; text: string } | null>(null);

  const run = async (target: DirectTarget, work: () => Promise<void>, savedText: string) => {
    if (pendingKey) return false;
    const key = targetKey(target);
    setPendingKey(key);
    setResult(null);
    try {
      await work();
      setResult({ key, ok: true, text: savedText });
      return true;
    } catch (error) {
      setResult({ key, ok: false, text: actionErrorText(error) });
      return false;
    } finally {
      setPendingKey(null);
      void queryClient.invalidateQueries({ queryKey: directTargetKey(userId) });
      void queryClient.invalidateQueries({ queryKey: queueKey(userId) });
    }
  };

  return {
    pending: pendingKey !== null,
    result,
    resultFor: (target: DirectTarget) => (result?.key === targetKey(target) ? result : null),
    hide: (target: DirectTarget, draft: HideDraft) =>
      run(
        target,
        () =>
          admin.hideTarget({
            ...target,
            note: draft.note.trim(),
            ...hideGroundPayload(draft.ground),
            ...(draft.notifyAuthor ? {} : { notifyAuthor: false as const }),
          }),
        COPY.actionsSavedHide,
      ),
    restore: (target: DirectTarget, note: string) =>
      run(target, () => admin.restoreTarget({ ...target, note: note.trim() }), COPY.actionsSavedRestore),
    banAuthor: (target: DirectTarget, input: AccountBanInput) =>
      run(
        target,
        () =>
          admin.banContentAuthor({
            ...target,
            reason: input.reason,
            note: input.note,
            ...(input.kind === "shadow" ? { kind: input.kind } : {}),
            ...(input.rule ? { rule: input.rule, legalBasis: input.legalBasis } : {}),
          }),
        COPY.actionsSavedBan,
      ),
  };
}

export type DirectActions = ReturnType<typeof useDirectActions>;
