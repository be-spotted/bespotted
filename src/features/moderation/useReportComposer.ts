import { useCallback, useState } from "react";

import type { BespottedApi } from "../../lib/api/client";
import type { TrackEvent } from "../map/session/useMapSession";
import { reportPayload, reportReady, type ReportDraft } from "./reportDraft";

type ReportComposerInput = {
  api: BespottedApi;
  setSnack: (message: string) => void;
  t: { reportAccepted: string; reportFailed: string };
  track: TrackEvent;
};

export function useReportComposer({ api, setSnack, t, track }: ReportComposerInput) {
  const [reportDraft, setReportDraft] = useState<ReportDraft | null>(null);
  const [reportSending, setReportSending] = useState(false);

  const closeReport = useCallback(() => setReportDraft(null), []);

  const submitReport = useCallback(
    async (details: string, goodFaith: boolean) => {
      if (!reportDraft || reportSending || !reportReady(reportDraft, details, goodFaith)) {
        return false;
      }
      setReportSending(true);
      try {
        const input = reportPayload(reportDraft, details, goodFaith);
        await api.account.report(input);
        track("content_report_submitted", {
          target_type: reportDraft.targetType,
          report_reason: reportDraft.reason,
          report_illegal: reportDraft.illegal,
          report_has_details: Boolean(input.details),
          ...reportDraft.properties,
        });
        setSnack(t.reportAccepted);
        setReportDraft(null);
        return true;
      } catch {
        setSnack(t.reportFailed);
        return false;
      } finally {
        setReportSending(false);
      }
    },
    [api, reportDraft, reportSending, setSnack, t, track],
  );

  return { closeReport, openReport: setReportDraft, reportDraft, reportSending, submitReport };
}
