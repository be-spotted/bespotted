import React from "react";

import type { AppLanguage } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { SETTINGS_COPY } from "../../../i18n/settingsCopy";
import { Dialog, DialogText } from "../../../ui/overlays/Dialog";
import { LegalLinks } from "../legal/LegalLinks";

type LegalSheetContext = {
  formatDetailTimestamp: (value: string) => string;
  language: AppLanguage;
  guestLegalAcceptedAt: string | null;
  legalAcceptedAt: string | null;
  readOnlyGuest: boolean;
  setLegalGateOpen: (open: boolean) => void;
  setLegalOpen: (open: boolean) => void;
  t: (typeof COPY)[AppLanguage];
};

const DOCUMENTS = ["terms", "privacy", "childSafety"] as const;

// webapp/src/features/legal/LegalSheet.tsx in its reading state: opened from
// Settings by an account that accepted, or by a guest, the same text and
// links, when the account accepted it and one Close, no switch. LegalSlot shows RulesStep otherwise.
export function LegalSheet({ ctx }: { ctx: LegalSheetContext }) {
  const { language, t } = ctx;
  const close = () => {
    ctx.setLegalOpen(false);
    ctx.setLegalGateOpen(false);
  };
  const acceptedAt = ctx.readOnlyGuest ? ctx.guestLegalAcceptedAt : ctx.legalAcceptedAt;
  return (
    <Dialog title={t.legalTitle} onClose={close} primary={{ label: SETTINGS_COPY[language].close, onPress: close }}>
      {[t.legalAge, t.legalTerms, t.legalPrivacy, t.legalRights, t.legalContact].map((line) => (
        <DialogText key={line}>{line}</DialogText>
      ))}
      <LegalLinks language={language} documents={DOCUMENTS} />
      {acceptedAt ? (
        <DialogText note>{`${t.legalStatusAccepted} · ${ctx.formatDetailTimestamp(acceptedAt)}`}</DialogText>
      ) : null}
    </Dialog>
  );
}
