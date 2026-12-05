import { SpotDetailSheet } from "../spots/SpotDetailSheet";
import { LegalSheet } from "../legal/LegalSheet";
import { FeedbackThanks } from "../moderation/FeedbackThanks";
import { AnalyticsConsentPrompt } from "../onboarding/AnalyticsConsentPrompt";
import { LAZY_SHEETS, LazySheetSlot, useSheetPrefetch } from "./lazySheets";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

// Same stacking order as the RN PortalHost: later sheets cover earlier ones.
// The post sheet stays in the first bundle: a shared link opens it at once.
export function PortalHost({ ctx }: { ctx: MapCtx }) {
  useSheetPrefetch(ctx.loading);
  return (
    <>
      <LazySheetSlot entry={LAZY_SHEETS.composer} ctx={ctx} />
      <SpotDetailSheet ctx={ctx} />
      <LazySheetSlot entry={LAZY_SHEETS.settings} ctx={ctx} />
      <LazySheetSlot entry={LAZY_SHEETS.profile} ctx={ctx} />
      <LazySheetSlot entry={LAZY_SHEETS.editProfile} ctx={ctx} />
      <LazySheetSlot entry={LAZY_SHEETS.notifications} ctx={ctx} />
      <LazySheetSlot entry={LAZY_SHEETS.messages} ctx={ctx} />
      <LazySheetSlot entry={LAZY_SHEETS.savedSpots} ctx={ctx} />
      <LazySheetSlot entry={LAZY_SHEETS.feedback} ctx={ctx} />
      <LazySheetSlot entry={LAZY_SHEETS.report} ctx={ctx} />
      <FeedbackThanks language={ctx.language} />
    </>
  );
}

// Layers that cover the whole viewport on every screen size.
export function ModalHost({ ctx }: { ctx: MapCtx }) {
  return (
    <>
      <LegalSheet ctx={ctx} />
      <AnalyticsConsentPrompt
        blocked={ctx.onboardingOpen || !ctx.accountLegalChecked}
        language={ctx.language}
        legalAccepted={Boolean(ctx.legalAcceptedAt)}
        onDecided={ctx.saveAccountAnalyticsConsent}
      />
    </>
  );
}
