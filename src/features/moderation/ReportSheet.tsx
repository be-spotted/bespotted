import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

import type { AppLanguage } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { Dialog, DialogText, Switch, TextField, space, type, useUiTheme } from "../../ui";
import { REPORT_DETAILS_MAX, reportReady, type ReportDraft } from "./reportDraft";

const DETAILS_ROWS = 4;

type ReportSheetProps = {
  ctx: {
    closeReport: () => void;
    reportDraft: ReportDraft | null;
    reportSending: boolean;
    submitReport: (details: string, goodFaith: boolean) => Promise<boolean>;
    t: (typeof COPY)[AppLanguage];
  };
};

// webapp/src/features/moderation/ReportSheet.tsx, the second step of the
// report dialog: the picked reason, the explanation and, for illegal content,
// the justification and good-faith statement a DSA notice needs.
export function ReportSheet({ ctx }: ReportSheetProps) {
  const { colors } = useUiTheme();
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
      secondary={{ label: t.cancel, onPress: ctx.closeReport }}
      primary={{
        label: t.reportSend,
        loading: ctx.reportSending,
        disabled: !reportReady(draft, details, goodFaith) || ctx.reportSending,
        onPress: () => void ctx.submitReport(details, goodFaith),
      }}
    >
      <Text style={[type.body, { fontWeight: "600", color: colors.textPrimary }]}>{draft.reason}</Text>
      <TextField
        multiline
        rows={DETAILS_ROWS}
        maxLength={REPORT_DETAILS_MAX}
        label={draft.illegal ? t.reportDetailsLabel : t.reportNoteLabel}
        value={details}
        help={help}
        counter={`${details.length}/${REPORT_DETAILS_MAX}`}
        onChange={setDetails}
      />
      {draft.illegal ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
          <View style={{ flex: 1 }}>
            <DialogText>{t.reportGoodFaith}</DialogText>
          </View>
          <Switch checked={goodFaith} label={t.reportGoodFaith} onChange={setGoodFaith} />
        </View>
      ) : null}
      <DialogText note>{t.reportPrivacy}</DialogText>
    </Dialog>
  );
}
