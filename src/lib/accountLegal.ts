import type { LegalAcceptanceStatus, LegalVersion } from "./api/types";
import {
  LEGAL_ACCEPTANCE_STORE,
  legalAcceptanceStoreKey,
} from "./configConstants";

export const CURRENT_LEGAL_VERSION = "terms-2026-11-06-beta-3";
export const CURRENT_PRIVACY_VERSION = "privacy-2026-11-06-beta-5";
export const LEGAL_MINIMUM_AGE = 16;

export type LegalStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

export type LegalAccountApi = {
  legalAcceptance: () => Promise<LegalAcceptanceStatus>;
  legalVersion: () => Promise<LegalVersion>;
};

export type AccountLegalState = {
  accepted: boolean;
  analyticsConsent: boolean | null;
};

export type LegalLoadResult = {
  acceptedAt: string | null;
  openGate: boolean;
  account: AccountLegalState | null;
};

type StoredLegalAcceptance = {
  acceptedAt?: string;
  accepted_at?: string;
  ageConfirmed?: boolean;
  age_confirmed?: boolean;
  legalVersion?: string;
  legal_version?: string;
  minimumAge?: number;
  minimum_age?: number;
  privacyVersion?: string;
  privacy_version?: string;
};

export type LegalInteractionState = "allow" | "wait" | "gate";

export const LEGAL_CHECK_TIMEOUT_MS = 8_000;

// The API client has no request timeout, and a stalled request would keep every
// gated action in "wait" for as long as the connection hangs.
function withinLegalCheckTimeout<T>(request: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("legal check timed out")), timeoutMs);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}

// "wait" means the account check has not finished, so the gate must not open
// for someone who may already have accepted.
export function legalInteractionState({
  accountLegalChecked,
  legalAcceptedAt,
  readOnlyGuest,
}: {
  accountLegalChecked: boolean;
  legalAcceptedAt: string | null;
  readOnlyGuest: boolean;
}): LegalInteractionState {
  if (readOnlyGuest || legalAcceptedAt) return "allow";
  return accountLegalChecked ? "gate" : "wait";
}

export function deviceLegalRecord(input: {
  acceptedAt?: string;
  legalVersion?: string;
  privacyVersion?: string;
  minimumAge?: number;
}) {
  return {
    acceptedAt: input.acceptedAt ?? new Date().toISOString(),
    ageConfirmed: true,
    legalVersion: input.legalVersion ?? CURRENT_LEGAL_VERSION,
    privacyVersion: input.privacyVersion ?? CURRENT_PRIVACY_VERSION,
    minimumAge: input.minimumAge ?? LEGAL_MINIMUM_AGE,
  };
}

// The account is the source of truth once signed in, so a choice made on one
// device is not asked again on the next. Device storage stays as the offline
// and demo fallback.
export async function loadLegalAcceptance({
  account,
  checkAccount,
  storage,
  timeoutMs = LEGAL_CHECK_TIMEOUT_MS,
  userId,
}: {
  account: LegalAccountApi;
  checkAccount: boolean;
  storage: LegalStorage;
  timeoutMs?: number;
  userId: string;
}): Promise<LegalLoadResult> {
  if (checkAccount) {
    const status = await withinLegalCheckTimeout(account.legalAcceptance(), timeoutMs).catch(() => null);
    if (status && typeof status.accepted === "boolean") {
      const analyticsConsent =
        typeof status.analyticsConsent === "boolean"
          ? status.analyticsConsent
          : null;
      if (!status.accepted) {
        return {
          acceptedAt: null,
          openGate: true,
          account: { accepted: false, analyticsConsent },
        };
      }
      if (typeof status.acceptedAt === "string") {
        const record = JSON.stringify(
          deviceLegalRecord({
            acceptedAt: status.acceptedAt,
            legalVersion: status.legalVersion,
            privacyVersion: status.privacyVersion,
            minimumAge: status.minimumAge,
          }),
        );
        await storage
          .setItem(legalAcceptanceStoreKey(userId), record)
          .catch(() => {});
        await storage.setItem(LEGAL_ACCEPTANCE_STORE, record).catch(() => {});
        return {
          acceptedAt: status.acceptedAt,
          openGate: false,
          account: { accepted: true, analyticsConsent },
        };
      }
    }
  }
  const device = await loadDeviceLegalAcceptance({ account, storage, timeoutMs, userId });
  return { ...device, account: null };
}

async function loadDeviceLegalAcceptance({
  account,
  storage,
  timeoutMs,
  userId,
}: {
  account: LegalAccountApi;
  storage: LegalStorage;
  timeoutMs: number;
  userId: string;
}): Promise<Omit<LegalLoadResult, "account">> {
  let value = await storage.getItem(legalAcceptanceStoreKey(userId));
  let currentLegal: LegalVersion | null = null;
  try {
    const fetched = await withinLegalCheckTimeout(account.legalVersion(), timeoutMs);
    if (
      typeof fetched?.legalVersion === "string" &&
      typeof fetched?.privacyVersion === "string" &&
      typeof fetched?.minimumAge === "number"
    ) {
      currentLegal = fetched;
    }
  } catch {}
  if (!value) {
    value = await storage.getItem(LEGAL_ACCEPTANCE_STORE);
    if (!value) return { acceptedAt: null, openGate: true };
    await storage.setItem(legalAcceptanceStoreKey(userId), value);
  }
  const parsed = JSON.parse(value) as StoredLegalAcceptance;
  const acceptedAt = parsed.acceptedAt ?? parsed.accepted_at ?? null;
  const ageConfirmed = parsed.ageConfirmed ?? parsed.age_confirmed ?? false;
  const versionsCurrent =
    currentLegal !== null &&
    (parsed.legalVersion ?? parsed.legal_version) === currentLegal.legalVersion &&
    (parsed.privacyVersion ?? parsed.privacy_version) ===
      currentLegal.privacyVersion &&
    (parsed.minimumAge ?? parsed.minimum_age) === currentLegal.minimumAge;
  if (acceptedAt && ageConfirmed && versionsCurrent) {
    return { acceptedAt, openGate: false };
  }
  return { acceptedAt: null, openGate: currentLegal !== null };
}
