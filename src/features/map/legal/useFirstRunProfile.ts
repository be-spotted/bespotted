import { useCallback, useEffect, useRef, useState } from "react";

import type { AppLanguage } from "../../../app/types";
import { userErrorMessage } from "../../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../../lib/api/client";
import {
  isEditableProfileHandle,
  normalizeProfileHandleInput,
  sanitizeProfileHandleInput,
} from "../../../lib/text";
import { MAP_COPY } from "../mapCopy";

export type FirstRunProfileInput = {
  accountLegalChecked: boolean;
  api: BespottedApi;
  currentUserId: string;
  enabled: boolean;
  gateOpen: boolean;
  language: AppLanguage;
  legalAcceptedAt: string | null;
  onSignInAvatarCopied: (avatarUrl: string) => void;
  profileName: string | null;
  signInImageUrl: string | null;
};

// An account gets its profile, and with it a handle people can search for,
// once it accepts the rules instead of at its first post.
export function useFirstRunProfile({
  accountLegalChecked,
  api,
  currentUserId,
  enabled,
  gateOpen,
  language,
  legalAcceptedAt,
  onSignInAvatarCopied,
  profileName,
  signInImageUrl,
}: FirstRunProfileInput) {
  const [suggestedHandle, setSuggestedHandle] = useState<string | null>(null);
  const [signInAvatarAccepted, setSignInAvatarAccepted] = useState(true);
  const [firstRunHandle, setFirstRunHandle] = useState("");
  const [firstRunHandleError, setFirstRunHandleError] = useState("");
  const ensuredFor = useRef<string | null>(null);
  const copy = MAP_COPY[language];
  const displayName = profileName?.trim() || undefined;

  useEffect(() => {
    setSuggestedHandle(null);
    setFirstRunHandle("");
    setFirstRunHandleError("");
    if (!enabled || !gateOpen) return;
    let active = true;
    api.users
      .handleSuggestion(displayName ?? "")
      .then(({ handle }) => {
        if (!active || !handle) return;
        setSuggestedHandle(handle);
        setFirstRunHandle(handle);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [api, currentUserId, displayName, enabled, gateOpen]);

  useEffect(() => {
    if (!enabled || !accountLegalChecked || !legalAcceptedAt || gateOpen) return;
    if (ensuredFor.current === currentUserId) return;
    ensuredFor.current = currentUserId;
    void api.users.createMe({ displayName }).catch(() => {});
  }, [accountLegalChecked, api, currentUserId, displayName, enabled, gateOpen, legalAcceptedAt]);

  const changedHandle =
    suggestedHandle !== null && firstRunHandle !== suggestedHandle
      ? normalizeProfileHandleInput(firstRunHandle)
      : undefined;

  const changeFirstRunHandle = useCallback((value: string) => {
    setFirstRunHandleError("");
    setFirstRunHandle(value.replace(/^@+/, "").toLowerCase());
  }, []);

  const tidyFirstRunHandle = useCallback(() => {
    setFirstRunHandle((value) => sanitizeProfileHandleInput(value));
  }, []);

  const validateFirstRunHandle = () => {
    if (changedHandle === undefined || isEditableProfileHandle(changedHandle)) return true;
    setFirstRunHandleError(copy.profileHandleInvalid);
    return false;
  };

  // False keeps the gate open: only a handle the person typed can be fixed there.
  const createFirstRunProfile = async () => {
    if (!enabled) return true;
    try {
      const created = await api.users.createMe({
        displayName,
        handle: changedHandle,
        useSignInAvatar: signInImageUrl ? signInAvatarAccepted : undefined,
      });
      ensuredFor.current = currentUserId;
      if (created.avatarUrl) onSignInAvatarCopied(created.avatarUrl);
      return true;
    } catch (error) {
      if (changedHandle === undefined) return true;
      setFirstRunHandleError(userErrorMessage(error, copy.profileSaveFailed, language));
      return false;
    }
  };

  const firstRunHandleOpen = gateOpen && suggestedHandle !== null;

  return {
    changeFirstRunHandle,
    createFirstRunProfile,
    firstRunAvatarUrl: firstRunHandleOpen ? signInImageUrl : null,
    firstRunHandle,
    firstRunHandleError,
    firstRunHandleOpen,
    setSignInAvatarAccepted,
    tidyFirstRunHandle,
    signInAvatarAccepted,
    validateFirstRunHandle,
  };
}
