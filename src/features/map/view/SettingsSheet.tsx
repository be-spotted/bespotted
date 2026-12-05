import React from "react";
import { ScrollView, View } from "react-native";

import { Sheet, SheetHeader } from "../../../ui/overlays/Sheet";
import { space } from "../../../ui/tokens/webTokens";
import type { GoBackContext } from "../navigation/useLayerBack";
import type { SettingsPage } from "../settings/useSettingsPage";
import { SettingsMainPage, type SettingsMainPageContext } from "./SettingsMainPage";
import { SettingsPrivacyPage, type SettingsPrivacyPageContext } from "./SettingsPrivacyPage";

type SettingsSheetContext = GoBackContext &
  SettingsMainPageContext &
  SettingsPrivacyPageContext & {
    bottomUiInset: number;
    settingsOpen: boolean;
    settingsPage: SettingsPage;
    topUiInset: number;
  };

// webapp/src/features/settings/SettingsSheet.tsx: Settings as a full-screen
// layer, the main page or the privacy sub-page. The back arrow is one Back
// step, so from the sub-page it returns to the main page.
export function SettingsSheet({ ctx }: { ctx: SettingsSheetContext }) {
  if (!ctx.settingsOpen) return null;
  const privacy = ctx.settingsPage === "privacy";
  const title = privacy ? ctx.t.privacyAndData : ctx.t.settings;
  return (
    <Sheet label={title}>
      <View style={{ flex: 1, paddingTop: ctx.topUiInset }}>
        <SheetHeader nav={{ kind: "back", language: ctx.language, onPress: ctx.goBack }} title={title} />
        <ScrollView
          key={ctx.settingsPage}
          contentContainerStyle={{ paddingBottom: ctx.bottomUiInset + space[5] }}
          keyboardShouldPersistTaps="handled"
        >
          {privacy ? <SettingsPrivacyPage ctx={ctx} /> : <SettingsMainPage ctx={ctx} />}
        </ScrollView>
      </View>
    </Sheet>
  );
}
