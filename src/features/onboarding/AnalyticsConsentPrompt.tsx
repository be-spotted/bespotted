import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useEffect, useState } from "react";

import type { AppLanguage } from "../../app/types";
import { ANALYTICS_CONSENT_COPY } from "../../i18n/analyticsConsentCopy";
import { AGE_LINE } from "../../i18n/legalCopy";
import { deviceLegalRecord } from "../../lib/accountLegal";
import { useAnalytics } from "../../lib/analytics";
import { LEGAL_ACCEPTANCE_STORE } from "../../lib/config";
import { Dialog, DialogText } from "../../ui";
import { noteDeviceLegalSaved } from "../map/legal/guestLegalAcceptance";
import { LegalLinks } from "../map/legal/LegalLinks";

type AnalyticsConsentPromptProps = {
  blocked?: boolean;
  language: AppLanguage;
  legalAccepted?: boolean;
  onDecided?: (granted: boolean) => void;
};

// The native twin of webapp/src/features/onboarding/AnalyticsConsentPrompt.tsx,
// docked over the post cards without a scrim. Here guests get it on the first
// visit and read while it is open; the web waits for sign-in. Nothing is sent
// before a choice, and the two choices weigh the same.
export function AnalyticsConsentPrompt({
  blocked = false,
  language,
  legalAccepted = false,
  onDecided,
}: AnalyticsConsentPromptProps) {
  const analytics = useAnalytics();
  const [saving, setSaving] = useState(false);
  const [deviceLegalChecked, setDeviceLegalChecked] = useState(false);
  const [deviceLegalAccepted, setDeviceLegalAccepted] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(LEGAL_ACCEPTANCE_STORE)
      .then((value) => {
        if (active) setDeviceLegalAccepted(Boolean(value));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setDeviceLegalChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const open =
    !blocked &&
    analytics.consentLoaded &&
    deviceLegalChecked &&
    !(analytics.consentDecided && (deviceLegalAccepted || legalAccepted));
  if (!open) return null;

  const choose = async (granted: boolean) => {
    setSaving(true);
    try {
      await analytics.setConsent(granted);
      onDecided?.(granted);
      try {
        await AsyncStorage.setItem(LEGAL_ACCEPTANCE_STORE, JSON.stringify(deviceLegalRecord({})));
        noteDeviceLegalSaved();
      } catch {
        // Blocked storage must not keep the card open: it asks again next launch.
      }
      setDeviceLegalAccepted(true);
    } finally {
      setSaving(false);
    }
  };
  const copy = ANALYTICS_CONSENT_COPY[language];

  return (
    <Dialog
      docked
      title={copy.title}
      equalActions
      secondary={{ label: copy.refuse, disabled: saving, onPress: () => void choose(false) }}
      primary={{ label: copy.allow, disabled: saving, onPress: () => void choose(true) }}
    >
      <DialogText>{copy.text}</DialogText>
      <LegalLinks
        language={language}
        lead={`${copy.terms} ${AGE_LINE[language]}`}
        documents={["terms", "privacy", "childSafety"]}
      />
    </Dialog>
  );
}
