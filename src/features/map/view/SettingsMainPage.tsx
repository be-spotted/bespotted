import * as Linking from "expo-linking";
import React from "react";

import type { AppLanguage } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { DONATE_COPY, DONATE_URL } from "../../../i18n/donateCopy";
import { SETTINGS_COPY } from "../../../i18n/settingsCopy";
import { SHELL_COPY } from "../../../i18n/shellCopy";
import { OfficialPostsSetting, type OfficialPostsSettingContext } from "../settings/OfficialPostsSetting";
import { PushSetting } from "../settings/PushSetting";
import { SettingsGroup, SettingsLinkRow } from "../settings/SettingsRows";
import type { SettingsPage } from "../settings/useSettingsPage";
import { SettingsPreferences, type SettingsPreferencesContext } from "./SettingsPreferences";

export type SettingsMainPageContext = SettingsPreferencesContext &
  OfficialPostsSettingContext & {
    demo: boolean;
    feedbackAvailable: boolean;
    language: AppLanguage;
    openFeedback: () => void;
    setSettingsPage: (page: SettingsPage) => void;
    t: (typeof COPY)[AppLanguage];
  };

// webapp/src/features/settings/SettingsSheet.tsx SettingsMainPage:
// Preferences, Notifications, Feed, the privacy and data link, Bespotted
// (Opinia, donate). No account row and no sign-out: both are in the account
// menu. The rows carry no helper lines.
export function SettingsMainPage({ ctx }: { ctx: SettingsMainPageContext }) {
  const { language, t } = ctx;
  const donate = DONATE_COPY[language];
  return (
    <>
      <SettingsPreferences ctx={ctx} />
      <PushSetting language={language} title={t.notifications} />
      <OfficialPostsSetting ctx={ctx} />
      <SettingsGroup>
        <SettingsLinkRow title={t.privacyAndData} onPress={() => ctx.setSettingsPage("privacy")} />
      </SettingsGroup>
      <SettingsGroup title={SETTINGS_COPY[language].about}>
        {!ctx.demo && ctx.feedbackAvailable ? (
          <SettingsLinkRow title={SHELL_COPY[language].feedbackShort} onPress={() => ctx.openFeedback()} />
        ) : null}
        <SettingsLinkRow
          title={donate.title}
          onPress={() => void Linking.openURL(DONATE_URL).catch(() => undefined)}
        />
      </SettingsGroup>
    </>
  );
}
