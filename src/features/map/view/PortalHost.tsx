import React from "react";
import { StyleSheet, View } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { ComposerSlot } from "../slots/ComposerSlot";
import { LegalSlot } from "../slots/LegalSlot";
import { MessagesSlot } from "../slots/MessagesSlot";
import { NotificationsSlot } from "../slots/NotificationsSlot";
import { PostDetailSlot } from "../slots/PostDetailSlot";
import { GrowLeadPlates } from "../../../ui/overlays/GrowLeadPlates";
import { ProfileSlot } from "../slots/ProfileSlot";
import { SettingsSlot } from "../slots/SettingsSlot";
import type { SlotContext } from "../slots/shellSlots";
import { AuthPromptSheet } from "./AuthPromptSheet";
import { FirstRunOnboarding } from "../../onboarding/FirstRunOnboarding";
import { AnalyticsConsentPrompt } from "../../onboarding/AnalyticsConsentPrompt";
import { PushOptInPrompt } from "../../notifications/PushOptInPrompt";
import { ReportSheet } from "../../moderation/ReportSheet";

export type PortalHostContext = SlotContext<typeof ComposerSlot> &
  SlotContext<typeof PostDetailSlot> &
  SlotContext<typeof SettingsSlot> &
  SlotContext<typeof ProfileSlot> &
  SlotContext<typeof NotificationsSlot> &
  SlotContext<typeof MessagesSlot> &
  SlotContext<typeof ReportSheet> &
  SlotContext<typeof LegalSlot> &
  SlotContext<typeof AuthPromptSheet> & {
    accountLegalChecked: boolean;
    language: AppLanguage;
    legalAcceptedAt: string | null;
    onboardingOpen: boolean;
    saveAccountAnalyticsConsent: React.ComponentProps<typeof AnalyticsConsentPrompt>["onDecided"];
  };

export function PortalHost({ ctx }: { ctx: PortalHostContext }) {
  const { language } = ctx;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <ComposerSlot ctx={ctx} />
      <GrowLeadPlates />
      <PostDetailSlot ctx={ctx} />
      <SettingsSlot ctx={ctx} />
      <ProfileSlot ctx={ctx} />
      <NotificationsSlot ctx={ctx} />
      <MessagesSlot ctx={ctx} />
      <ReportSheet ctx={ctx} />
      <LegalSlot ctx={ctx} />
      <AuthPromptSheet ctx={ctx} />
      <FirstRunOnboarding ctx={ctx} />
      <AnalyticsConsentPrompt
        blocked={ctx.onboardingOpen || !ctx.accountLegalChecked}
        language={language}
        legalAccepted={Boolean(ctx.legalAcceptedAt)}
        onDecided={ctx.saveAccountAnalyticsConsent}
      />
      <PushOptInPrompt
        blocked={ctx.onboardingOpen || !ctx.accountLegalChecked || !ctx.legalAcceptedAt}
        language={language}
      />
    </View>
  );
}
