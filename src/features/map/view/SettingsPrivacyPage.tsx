import React from "react";

import type { AppLanguage } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { SETTINGS_COPY } from "../../../i18n/settingsCopy";
import { AnalyticsSetting } from "../settings/AnalyticsSetting";
import { DeleteAccountRow, type DeleteAccountRowContext } from "../settings/DeleteAccountRow";
import { FriendsListSetting, type FriendsListSettingContext } from "../settings/FriendsListSetting";
import { MessagePolicyRow, type MessagePolicyRowContext } from "../settings/MessagePolicyRow";
import { SettingsGroup, SettingsLinkRow } from "../settings/SettingsRows";

export type SettingsPrivacyPageContext = DeleteAccountRowContext &
  FriendsListSettingContext &
  MessagePolicyRowContext & {
    exportAccountData: () => void | Promise<void>;
    formatDetailTimestamp: (value: string) => string;
    language: AppLanguage;
    guestLegalAcceptedAt: string | null;
    legalAcceptedAt: string | null;
    readOnlyGuest: boolean;
    saveAccountAnalyticsConsent: (granted: boolean) => void;
    setLegalOpen: (open: boolean) => void;
    t: (typeof COPY)[AppLanguage];
  };

// webapp/src/features/settings/SettingsPrivacyPage.tsx: the rarer choices,
// one level under Settings. Account deletion sits alone in the last group.
export function SettingsPrivacyPage({ ctx }: { ctx: SettingsPrivacyPageContext }) {
  const { t } = ctx;
  // A guest reads the status from this device: the first-run card accepted
  // the rules there. Nothing on it, the row names the documents instead.
  const acceptedAt = ctx.readOnlyGuest ? ctx.guestLegalAcceptedAt : ctx.legalAcceptedAt;
  const missing = ctx.readOnlyGuest ? t.legalStatusGuest : t.legalStatusMissing;
  return (
    <>
      <AnalyticsSetting language={ctx.language} onSaved={ctx.saveAccountAnalyticsConsent} />
      <FriendsListSetting ctx={ctx} />
      <MessagePolicyRow ctx={ctx} />
      <SettingsGroup>
        <SettingsLinkRow
          title={t.legal}
          description={acceptedAt ? `${t.legalStatusAccepted} · ${ctx.formatDetailTimestamp(acceptedAt)}` : missing}
          onPress={() => ctx.setLegalOpen(true)}
        />
        {!ctx.readOnlyGuest ? (
          <SettingsLinkRow
            title={t.exportData}
            description={SETTINGS_COPY[ctx.language].exportHint}
            chevron={false}
            onPress={() => void ctx.exportAccountData()}
          />
        ) : null}
      </SettingsGroup>
      {!ctx.readOnlyGuest ? <DeleteAccountRow ctx={ctx} /> : null}
    </>
  );
}
