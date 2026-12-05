import React, { useState } from "react";
import { Text, View } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { COPY } from "../../../i18n/copy";
import { useAnalytics } from "../../../lib/analytics";
import { Spinner } from "../../../ui/controls/Spinner";
import { Switch } from "../../../ui/controls/Switch";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space, type } from "../../../ui/tokens/webTokens";
import { SettingsDetail, SettingsGroup, SettingsNote, SettingsRow } from "./SettingsRows";

const LOADING_SPINNER = 14;

// webapp/src/features/settings/SettingsPrivacyPage.tsx AnalyticsSetting: the
// analytics choice, apart from accepting the Terms. The full description stays
// one tap away behind "More".
export function AnalyticsSetting({
  language,
  onSaved,
}: {
  language: AppLanguage;
  onSaved?: (granted: boolean) => void;
}) {
  const analytics = useAnalytics();
  const { colors } = useUiTheme();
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
    <SettingsGroup>
      <SettingsRow
        title={
          <View style={{ flexDirection: "row", alignItems: "center", gap: space[2] }}>
            <Text style={[type.body, { fontWeight: "500", color: colors.textPrimary }]}>{t.analyticsTitle}</Text>
            {!analytics.consentLoaded ? <Spinner size={LOADING_SPINNER} /> : null}
          </View>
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
        {!analytics.configured ? <SettingsNote>{t.analyticsUnavailable}</SettingsNote> : null}
        {errorMessage ? <SettingsNote tone="error">{errorMessage}</SettingsNote> : null}
      </SettingsRow>
    </SettingsGroup>
  );
}
