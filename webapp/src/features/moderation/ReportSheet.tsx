import { useEffect, useState } from "react";

import { REPORT_DETAILS_MAX, reportReady } from "@shared/features/moderation/reportDraft";

import { Dialog } from "../../ui/Dialog";
import { Switch, TextField } from "../../ui/controls";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";

// After the reason is picked: an explanation, and for illegal content the
// justification and good-faith statement a DSA notice needs.
export function ReportSheet({ ctx }: { ctx: MapCtx }) {
  const { reportDraft: draft, t } = ctx;
  const [details, setDetails] = useState("");
  const [goodFaith, setGoodFaith] = useState(false);

  useEffect(() => {
    setDetails("");
    setGoodFaith(false);
  }, [draft]);

  if (!draft) return null;
  const help = draft.illegal ? t.reportDetailsRequired : t.reportDetailsOptional;
  return (
    <Dialog
      title={draft.title}
      onClose={ctx.closeReport}
      secondary={{ label: t.cancel, onClick: ctx.closeReport }}
      primary={{
        label: t.reportSend,
        loading: ctx.reportSending,
        disabled: !reportReady(draft, details, goodFaith) || ctx.reportSending,
        onClick: () => void ctx.submitReport(details, goodFaith),
      }}
    >
      <p className="dialog-row-title">{draft.reason}</p>
      <TextField
        multiline
        rows={4}
        maxLength={REPORT_DETAILS_MAX}
        label={draft.illegal ? t.reportDetailsLabel : t.reportNoteLabel}
        value={details}
        help={help}
        counter={`${details.length}/${REPORT_DETAILS_MAX}`}
        onChange={setDetails}
      />
      {draft.illegal ? (
        <div className="dialog-row">
          <span className="dialog-text">{t.reportGoodFaith}</span>
          <Switch checked={goodFaith} label={t.reportGoodFaith} onChange={setGoodFaith} />
        </div>
      ) : null}
      <p className="dialog-note">{t.reportPrivacy}</p>
    </Dialog>
  );
}
