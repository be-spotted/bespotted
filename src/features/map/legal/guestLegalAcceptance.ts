import { useEffect, useState } from "react";

import {
  CURRENT_LEGAL_VERSION,
  CURRENT_PRIVACY_VERSION,
  LEGAL_MINIMUM_AGE,
  type LegalStorage,
} from "../../../lib/accountLegal";
import { LEGAL_ACCEPTANCE_STORE } from "../../../lib/configConstants";

// When this device accepted the current rules, from the record the first-run
// consent card or an earlier sign-in left. Older or partial records count as
// not accepted.
export function guestLegalAcceptedAt(value: string | null): string | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown> | null;
    const acceptedAt = parsed?.acceptedAt;
    if (
      typeof acceptedAt !== "string" ||
      Number.isNaN(new Date(acceptedAt).getTime()) ||
      parsed?.ageConfirmed !== true ||
      parsed.legalVersion !== CURRENT_LEGAL_VERSION ||
      parsed.privacyVersion !== CURRENT_PRIVACY_VERSION ||
      parsed.minimumAge !== LEGAL_MINIMUM_AGE
    ) {
      return null;
    }
    return acceptedAt;
  } catch {
    return null;
  }
}

// The first-run card saves the record over a map that already read it.
const savedListeners = new Set<() => void>();
export function noteDeviceLegalSaved() {
  savedListeners.forEach((listener) => listener());
}

// A guest's status is read from the device only. It stays apart from the
// account's acceptance, which gates actions and the analytics card.
export function useGuestLegalAcceptance(readOnlyGuest: boolean, storage: Pick<LegalStorage, "getItem">) {
  const [acceptedAt, setAcceptedAt] = useState<string | null>(null);
  const [saves, setSaves] = useState(0);
  useEffect(() => {
    const listener = () => setSaves((count) => count + 1);
    savedListeners.add(listener);
    return () => {
      savedListeners.delete(listener);
    };
  }, []);
  useEffect(() => {
    if (!readOnlyGuest) {
      setAcceptedAt(null);
      return;
    }
    let active = true;
    storage
      .getItem(LEGAL_ACCEPTANCE_STORE)
      .then((value) => {
        if (active) setAcceptedAt(guestLegalAcceptedAt(value));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [readOnlyGuest, saves, storage]);
  return acceptedAt;
}
