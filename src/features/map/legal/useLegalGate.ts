import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useState } from "react";
import { Keyboard } from "react-native";

import type { AppLanguage } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import {
  CURRENT_LEGAL_VERSION,
  CURRENT_PRIVACY_VERSION,
  LEGAL_MINIMUM_AGE,
  legalInteractionState,
} from "../../../lib/accountLegal";
import { ApiRequestError } from "../../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../../lib/api/client";
import { LEGAL_ACCEPTANCE_STORE, legalAcceptanceStoreKey } from "../../../lib/configConstants";
import { useAccountLegalSync } from "../../../lib/useAccountLegalSync";
import { useFirstRunProfile } from "./useFirstRunProfile";
import { useGuestLegalAcceptance } from "./guestLegalAcceptance";

export type LegalGateInput = {
  analytics: Parameters<typeof useAccountLegalSync>[0]["analytics"];
  api: BespottedApi;
  currentUserId: string;
  demo: boolean;
  language: AppLanguage;
  onSignInAvatarCopied: (avatarUrl: string) => void;
  profileName: string | null;
  readOnlyGuest: boolean;
  requireAuth: (reason: string) => boolean;
  setSnack: (message: string) => void;
  signInImageUrl: string | null;
  t: (typeof COPY)[AppLanguage];
};

export const isSessionError = (error: unknown) =>
  error instanceof ApiRequestError &&
  (error.status === 401 ||
    error.status === 403 ||
    error.code === "unauthorized" ||
    error.code === "forbidden");

export function useLegalGate({
  analytics,
  api,
  currentUserId,
  demo,
  language,
  onSignInAvatarCopied,
  profileName,
  readOnlyGuest,
  requireAuth,
  setSnack,
  signInImageUrl,
  t,
}: LegalGateInput) {
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalGateOpen, setLegalGateOpen] = useState(false);
  const [legalAcceptedAt, setLegalAcceptedAt] = useState<string | null>(null);

  const { accountLegalChecked, saveAccountAnalyticsConsent } = useAccountLegalSync({
    account: api.account,
    analytics,
    currentUserId,
    demo,
    readOnlyGuest,
    setLegalAcceptedAt,
    setLegalGateOpen,
    storage: AsyncStorage,
  });

  const guestLegalAcceptedAt = useGuestLegalAcceptance(readOnlyGuest, AsyncStorage);

  const firstRunProfile = useFirstRunProfile({
    accountLegalChecked,
    api,
    currentUserId,
    enabled: !demo && !readOnlyGuest && Boolean(currentUserId),
    gateOpen: legalGateOpen,
    language,
    legalAcceptedAt,
    onSignInAvatarCopied,
    profileName,
    signInImageUrl,
  });

  const requireLegal = useCallback(
    (_reason: string) => {
      const state = legalInteractionState({
        accountLegalChecked,
        legalAcceptedAt,
        readOnlyGuest,
      });
      if (state === "allow") return false;
      if (state === "wait") {
        setSnack(t.legalChecking);
        return true;
      }
      Keyboard.dismiss();
      setLegalGateOpen(true);
      setSnack(t.legalRequired);
      return true;
    },
    [accountLegalChecked, legalAcceptedAt, readOnlyGuest, setSnack, t.legalChecking, t.legalRequired],
  );

  const canInteract = useCallback(
    (reason: string) => !requireAuth(reason) && !requireLegal(reason),
    [requireAuth, requireLegal],
  );

  // The age comes from its own switch in the rules step: the Terms promise an
  // age confirmation and the server stores it, so nothing is sent without it.
  const acceptLegal = async (ageConfirmed: boolean) => {
    if (!ageConfirmed) return;
    if (!firstRunProfile.validateFirstRunHandle()) return;
    let requestPayload = {
      legalVersion: CURRENT_LEGAL_VERSION,
      privacyVersion: CURRENT_PRIVACY_VERSION,
      ageConfirmed,
      minimumAge: LEGAL_MINIMUM_AGE,
      locale: language,
      analyticsConsent: analytics.consentDecided
        ? analytics.consent === "granted"
        : undefined,
    };
    try {
      let acceptedAt = new Date().toISOString();
      if (!demo) {
        const currentLegal = await api.account.legalVersion();
        if (
          typeof currentLegal?.legalVersion !== "string" ||
          typeof currentLegal?.privacyVersion !== "string" ||
          currentLegal?.minimumAge !== LEGAL_MINIMUM_AGE
        ) {
          throw new Error("Invalid legal version response");
        }
        requestPayload = {
          ...requestPayload,
          legalVersion: currentLegal.legalVersion,
          privacyVersion: currentLegal.privacyVersion,
          minimumAge: currentLegal.minimumAge,
        };
        const accepted = await api.account.acceptLegal(requestPayload);
        if (
          typeof accepted?.acceptedAt !== "string" ||
          Number.isNaN(new Date(accepted.acceptedAt).getTime())
        ) {
          throw new Error("Invalid legal acceptance response");
        }
        acceptedAt = accepted.acceptedAt;
        if (!(await firstRunProfile.createFirstRunProfile())) return;
      }
      const storedAcceptance = JSON.stringify({ ...requestPayload, acceptedAt });
      await AsyncStorage.setItem(legalAcceptanceStoreKey(currentUserId), storedAcceptance);
      await AsyncStorage.setItem(LEGAL_ACCEPTANCE_STORE, storedAcceptance);
      setLegalAcceptedAt(acceptedAt);
      setLegalGateOpen(false);
      setLegalOpen(false);
    } catch (error) {
      setSnack(isSessionError(error) ? t.legalSessionExpired : t.legalAcceptFailed);
    }
  };

  const {
    changeFirstRunHandle,
    firstRunAvatarUrl,
    firstRunHandle,
    firstRunHandleError,
    firstRunHandleOpen,
    setSignInAvatarAccepted,
    signInAvatarAccepted,
    tidyFirstRunHandle,
  } = firstRunProfile;

  return {
    acceptLegal,
    changeFirstRunHandle,
    firstRunAvatarUrl,
    firstRunHandle,
    firstRunHandleError,
    firstRunHandleOpen,
    setSignInAvatarAccepted,
    signInAvatarAccepted,
    tidyFirstRunHandle,
    accountLegalChecked,
    canInteract,
    guestLegalAcceptedAt,
    legalAcceptedAt,
    legalGateOpen,
    legalOpen,
    requireLegal,
    saveAccountAnalyticsConsent,
    setLegalAcceptedAt,
    setLegalGateOpen,
    setLegalOpen,
  };
}

export type LegalGate = ReturnType<typeof useLegalGate>;
