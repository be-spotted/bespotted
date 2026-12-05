import { useState } from "react";

import type { AppLanguage } from "@shared/app/types";
import { COPY } from "@shared/i18n/copy";
import { SETTINGS_COPY } from "@shared/i18n/settingsCopy";

import { Spinner, Switch } from "../../ui/controls";
import { useAnalytics } from "../../lib/analytics";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { MessagePolicySetting } from "../messages/MessagePolicySetting";
import { FriendsListPrivacySetting } from "./FriendsListPrivacySetting";
import { DeleteAccountRow } from "./DeleteAccountRow";
import { SettingsDetail, SettingsGroup, SettingsLinkRow, SettingsRow } from "./SettingsRows";

function AnalyticsSetting({
  language,
  onSaved,
}: {
  language: AppLanguage;
  onSaved?: (granted: boolean) => void;
}) {
  const analytics = useAnalytics();
  const t = COPY[language];
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const granted = analytics.consent === "granted";
  const update = async (next: boolean) => {
    if (saving || granted === next) return;
    setSaving(true);
    setErrorMessage("");
    try {
      await analytics.setConsent(next);
      onSaved?.(next);
    } catch {
      setErrorMessage(t.analyticsPreferenceFailed);
    } finally {
      setSaving(false);
    }
  };
  return (
    <SettingsRow
      title={
        <>
          {t.analyticsTitle} {!analytics.consentLoaded ? <Spinner size={14} /> : null}
        </>
      }
      control={
        <Switch
          checked={granted}
          label={t.analyticsTitle}
          disabled={saving || !analytics.consentLoaded}
          onChange={(next) => void update(next)}
        />
      }
    >
      <SettingsDetail language={language} text={t.analyticsDescription} />
      {!analytics.configured ? (
        <p className="settings-row-description settings-row-detail">{t.analyticsUnavailable}</p>
      ) : null}
      {errorMessage ? <p className="inline-error" role="alert">{errorMessage}</p> : null}
    </SettingsRow>
  );
}

export function SettingsPrivacyPage({ ctx }: { ctx: MapCtx }) {
  const { t } = ctx;
  // A guest reads the status from this device: the first-run card accepted
  // the rules there. Nothing on it, the row names the documents instead.
  const acceptedAt = ctx.readOnlyGuest ? ctx.guestLegalAcceptedAt : ctx.legalAcceptedAt;
  const missing = ctx.readOnlyGuest ? t.legalStatusGuest : t.legalStatusMissing;
  return (
    <>
      <SettingsGroup>
        <AnalyticsSetting language={ctx.language} onSaved={ctx.saveAccountAnalyticsConsent} />
      </SettingsGroup>
      <FriendsListPrivacySetting ctx={ctx} />
      <MessagePolicySetting ctx={ctx} />
      <SettingsGroup>
        <SettingsLinkRow
          title={t.legal}
          description={
            acceptedAt ? `${t.legalStatusAccepted} · ${ctx.formatDetailTimestamp(acceptedAt)}` : missing
          }
          onClick={() => ctx.setLegalOpen(true)}
        />
        {!ctx.readOnlyGuest ? (
          <SettingsLinkRow
            title={t.exportData}
            description={SETTINGS_COPY[ctx.language].exportHint}
            chevron={false}
            onClick={() => void ctx.exportAccountData()}
          />
        ) : null}
      </SettingsGroup>
      {!ctx.readOnlyGuest ? <DeleteAccountRow ctx={ctx} /> : null}
    </>
  );
}
