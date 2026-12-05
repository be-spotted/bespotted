import type { ReportInput, ReportTargetType } from "../../lib/api/types";

export const REPORT_DETAILS_MAX = 1000;
export const ILLEGAL_DETAILS_MIN = 10;

// A report the person is about to send: the reason is picked, the explanation
// and, for illegal content, the good-faith statement are still open.
export type ReportDraft = {
  targetType: ReportTargetType;
  targetId: string;
  title: string;
  reason: string;
  illegal: boolean;
  properties?: Record<string, boolean | string | number>;
};

export const reportReady = (draft: ReportDraft, details: string, goodFaith: boolean) =>
  !draft.illegal || (details.trim().length >= ILLEGAL_DETAILS_MIN && goodFaith);

export const reportPayload = (
  draft: ReportDraft,
  details: string,
  goodFaith: boolean,
): ReportInput => {
  const text = details.trim().slice(0, REPORT_DETAILS_MAX);
  return {
    targetType: draft.targetType,
    targetId: draft.targetId,
    reason: draft.reason,
    ...(text ? { details: text } : {}),
    ...(draft.illegal ? { illegal: true, goodFaith } : {}),
  };
};
