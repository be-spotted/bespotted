import { useCallback, useEffect, useState } from "react";

import {
  loadLegalAcceptance,
  type AccountLegalState,
  type LegalAccountApi,
  type LegalStorage,
} from "./accountLegal";

type AnalyticsConsentState = {
  consent: "granted" | "denied";
  consentDecided: boolean;
  consentLoaded: boolean;
  setConsent: (granted: boolean) => Promise<void>;
};

type AccountConsentApi = LegalAccountApi & {
  setAnalyticsConsent: (granted: boolean) => Promise<unknown>;
};

type PendingAccountState = AccountLegalState & { userId: string };

export function useAccountLegalSync({
  account,
  analytics,
  currentUserId,
  demo,
  readOnlyGuest,
  setLegalAcceptedAt,
  setLegalGateOpen,
  storage,
}: {
  account: AccountConsentApi;
  analytics: AnalyticsConsentState;
  currentUserId: string;
  demo: boolean;
  readOnlyGuest: boolean;
  setLegalAcceptedAt: (acceptedAt: string | null) => void;
  setLegalGateOpen: (open: boolean) => void;
  storage: LegalStorage;
}) {
  const [checkedUserId, setCheckedUserId] = useState<string | null>(null);
  const [pendingAccount, setPendingAccount] =
    useState<PendingAccountState | null>(null);
  const syncAccount = !demo && !readOnlyGuest && Boolean(currentUserId);

  useEffect(() => {
    setPendingAccount(null);
    if (readOnlyGuest || !currentUserId) {
      setLegalAcceptedAt(null);
      return;
    }
    let active = true;
    loadLegalAcceptance({
      account,
      checkAccount: !demo,
      storage,
      userId: currentUserId,
    })
      .then((result) => {
        if (!active) return;
        setLegalAcceptedAt(result.acceptedAt);
        if (result.openGate) setLegalGateOpen(true);
        if (result.account) {
          setPendingAccount({ userId: currentUserId, ...result.account });
        }
      })
      .catch(() => {
        if (active) setLegalGateOpen(true);
      })
      .finally(() => {
        if (active) setCheckedUserId(currentUserId);
      });
    return () => {
      active = false;
    };
  }, [account, currentUserId, demo, readOnlyGuest]);

  const { consent, consentDecided, consentLoaded, setConsent } = analytics;
  useEffect(() => {
    if (!pendingAccount || !consentLoaded) return;
    setPendingAccount(null);
    if (pendingAccount.userId !== currentUserId) return;
    const { accepted, analyticsConsent } = pendingAccount;
    if (analyticsConsent !== null) {
      if (!consentDecided || (consent === "granted") !== analyticsConsent) {
        void setConsent(analyticsConsent).catch(() => {});
      }
    } else if (accepted && consentDecided) {
      void account.setAnalyticsConsent(consent === "granted").catch(() => {});
    }
  }, [
    account,
    consent,
    consentDecided,
    consentLoaded,
    currentUserId,
    pendingAccount,
    setConsent,
  ]);

  const saveAccountAnalyticsConsent = useCallback(
    (granted: boolean) => {
      if (!syncAccount) return;
      void account.setAnalyticsConsent(granted).catch(() => {});
    },
    [account, syncAccount],
  );

  const accountLegalChecked =
    readOnlyGuest ||
    !currentUserId ||
    (checkedUserId === currentUserId && pendingAccount === null);

  return { accountLegalChecked, saveAccountAnalyticsConsent };
}
