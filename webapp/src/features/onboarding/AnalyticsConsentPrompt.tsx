import { useState } from "react";

import type { AppLanguage } from "@shared/app/types";
import { ANALYTICS_CONSENT_COPY } from "@shared/i18n/analyticsConsentCopy";
import { AGE_LINE } from "@shared/i18n/legalCopy";

import { Dialog } from "../../ui/Dialog";
import { LegalLinks } from "../legal/LegalLinks";

import { useAnalytics } from "../../lib/analytics";

// Port of onboarding/AnalyticsConsentPrompt.
export function AnalyticsConsentPrompt({
  blocked = false,
  language,
  legalAccepted = false,
  onDecided,
}: {
  blocked?: boolean;
  language: AppLanguage;
  legalAccepted?: boolean;
  onDecided?: (granted: boolean) => void;
}) {
  const analytics = useAnalytics();
  const [saving, setSaving] = useState(false);
  // A guest is not asked on arrival: the card would cover the first screen,
  // and nothing is sent without a choice. An account is asked once it is past
  // the rules step. Without a build key there is no choice to ask for.
  const open =
    analytics.configured &&
    !blocked &&
    analytics.consentLoaded &&
    legalAccepted &&
    !analytics.consentDecided;
  if (!open) return null;

  const choose = async (granted: boolean) => {
    setSaving(true);
    try {
      await analytics.setConsent(granted);
      onDecided?.(granted);
    } finally {
      setSaving(false);
    }
  };
  const copy = ANALYTICS_CONSENT_COPY[language];

  // Not blocking: nothing is sent before a choice. The two choices weigh the same.
  return (
    <Dialog
      docked
      // It arrives after the account answers, so it fades in instead of popping up.
      arriving
      title={copy.title}
      className="consent-card"
      equalActions
      secondary={{ label: copy.refuse, disabled: saving, onClick: () => void choose(false) }}
      primary={{ label: copy.allow, disabled: saving, onClick: () => void choose(true) }}
    >
      <p className="dialog-text">{copy.text}</p>
      <LegalLinks
        language={language}
        lead={`${copy.terms} ${AGE_LINE[language]}`}
        documents={["terms", "privacy", "childSafety"]}
      />
    </Dialog>
  );
}
