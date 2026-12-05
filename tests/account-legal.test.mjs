import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  CURRENT_LEGAL_VERSION,
  CURRENT_PRIVACY_VERSION,
  deviceLegalRecord,
  legalInteractionState,
  loadLegalAcceptance,
} = await import("../src/lib/accountLegal.ts");

const { LEGAL_ACCEPTANCE_STORE, legalAcceptanceStoreKey } = await import(
  "../src/lib/configConstants.ts"
);

const USER_STORE = legalAcceptanceStoreKey("user-1");
const current = {
  legalVersion: CURRENT_LEGAL_VERSION,
  privacyVersion: CURRENT_PRIVACY_VERSION,
  minimumAge: 16,
};

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      values.set(key, value);
    },
  };
}

function account({ status, fail = false }) {
  const calls = [];
  return {
    calls,
    legalAcceptance: async () => {
      calls.push("legalAcceptance");
      if (fail) throw new Error("offline");
      return status;
    },
    legalVersion: async () => {
      calls.push("legalVersion");
      if (fail) throw new Error("offline");
      return current;
    },
  };
}

test("an acceptance saved on the account skips the gate on a new device", async () => {
  const storage = memoryStorage();
  const result = await loadLegalAcceptance({
    account: account({
      status: {
        accepted: true,
        acceptedAt: "2026-10-01T10:00:00Z",
        ...current,
        ageConfirmed: true,
        analyticsConsent: false,
      },
    }),
    checkAccount: true,
    storage,
    userId: "user-1",
  });

  assert.deepEqual(result, {
    acceptedAt: "2026-10-01T10:00:00Z",
    openGate: false,
    account: { accepted: true, analyticsConsent: false },
  });
  const cached = JSON.parse(storage.values.get(USER_STORE));
  assert.equal(cached.privacyVersion, CURRENT_PRIVACY_VERSION);
  assert.equal(cached.ageConfirmed, true);
  assert.ok(storage.values.get(LEGAL_ACCEPTANCE_STORE));
});

test("an account without a current acceptance opens the gate even with a device record", async () => {
  const storage = memoryStorage({
    [USER_STORE]: JSON.stringify(deviceLegalRecord({})),
  });
  const result = await loadLegalAcceptance({
    account: account({
      status: { accepted: false, acceptedAt: null, analyticsConsent: true },
    }),
    checkAccount: true,
    storage,
    userId: "user-1",
  });

  assert.deepEqual(result, {
    acceptedAt: null,
    openGate: true,
    account: { accepted: false, analyticsConsent: true },
  });
});

test("an unreachable account falls back to the device record", async () => {
  const storage = memoryStorage({
    [USER_STORE]: JSON.stringify(
      deviceLegalRecord({ acceptedAt: "2026-09-01T00:00:00Z" }),
    ),
  });
  const api = account({ fail: true });
  const result = await loadLegalAcceptance({
    account: api,
    checkAccount: true,
    storage,
    userId: "user-1",
  });

  assert.deepEqual(result, {
    acceptedAt: null,
    openGate: false,
    account: null,
  });
});

test("a stalled account check times out instead of keeping the check open", async () => {
  const never = () => new Promise(() => {});
  const result = await loadLegalAcceptance({
    account: { legalAcceptance: never, legalVersion: never },
    checkAccount: true,
    storage: memoryStorage({}),
    timeoutMs: 5,
    userId: "user-1",
  });

  assert.equal(result.acceptedAt, null);
  assert.equal(result.account, null);
});

test("demo mode reads only the device record", async () => {
  const storage = memoryStorage({
    [USER_STORE]: JSON.stringify(
      deviceLegalRecord({ acceptedAt: "2026-09-01T00:00:00Z" }),
    ),
  });
  const api = account({ status: { accepted: false, acceptedAt: null } });
  const result = await loadLegalAcceptance({
    account: api,
    checkAccount: false,
    storage,
    userId: "user-1",
  });

  assert.deepEqual(api.calls, ["legalVersion"]);
  assert.deepEqual(result, {
    acceptedAt: "2026-09-01T00:00:00Z",
    openGate: false,
    account: null,
  });
});

test("a device record from before an update does not pass for a new account", async () => {
  const storage = memoryStorage({
    [LEGAL_ACCEPTANCE_STORE]: JSON.stringify(
      deviceLegalRecord({ acceptedAt: "2026-09-01T00:00:00Z", legalVersion: "terms-old" }),
    ),
  });
  const result = await loadLegalAcceptance({
    account: account({ status: { accepted: false, acceptedAt: null } }),
    checkAccount: false,
    storage,
    userId: "user-1",
  });

  assert.deepEqual(result, { acceptedAt: null, openGate: true, account: null });
});

test("a device record without an age confirmation does not pass", async () => {
  const { ageConfirmed: _ageConfirmed, ...withoutAge } = deviceLegalRecord({
    acceptedAt: "2026-09-01T00:00:00Z",
  });
  const storage = memoryStorage({ [LEGAL_ACCEPTANCE_STORE]: JSON.stringify(withoutAge) });
  const result = await loadLegalAcceptance({
    account: account({ status: { accepted: false, acceptedAt: null } }),
    checkAccount: false,
    storage,
    userId: "user-1",
  });

  assert.equal(result.acceptedAt, null);
  assert.equal(result.openGate, true);
});

test("a current device record still passes for an account with no own record", async () => {
  const storage = memoryStorage({
    [LEGAL_ACCEPTANCE_STORE]: JSON.stringify(
      deviceLegalRecord({ acceptedAt: "2026-09-01T00:00:00Z" }),
    ),
  });
  const result = await loadLegalAcceptance({
    account: account({ status: { accepted: false, acceptedAt: null } }),
    checkAccount: false,
    storage,
    userId: "user-1",
  });

  assert.equal(result.acceptedAt, "2026-09-01T00:00:00Z");
  assert.equal(result.openGate, false);
});

test("deleting the account also forgets the device-level legal record", () => {
  const actions = readFileSync(
    new URL("../src/features/map/account/useAccountActions.ts", import.meta.url),
    "utf8",
  );
  const removal = actions.slice(actions.indexOf("AsyncStorage.multiRemove(["), actions.indexOf("setLegalAcceptedAt(null)"));
  assert.match(removal, /legalAcceptanceStoreKey\(currentUserId\),\s+LEGAL_ACCEPTANCE_STORE,/);
});

test("the first-run record uses the versions the API accepts", () => {
  const record = deviceLegalRecord({});
  assert.equal(record.legalVersion, CURRENT_LEGAL_VERSION);
  assert.equal(record.privacyVersion, CURRENT_PRIVACY_VERSION);
  assert.equal(record.minimumAge, 16);
});

test("the legal gate waits for the account check instead of opening early", () => {
  const base = { accountLegalChecked: false, legalAcceptedAt: null, readOnlyGuest: false };
  assert.equal(legalInteractionState(base), "wait");
  assert.equal(legalInteractionState({ ...base, accountLegalChecked: true }), "gate");
  assert.equal(
    legalInteractionState({ ...base, legalAcceptedAt: "2026-09-01T00:00:00Z" }),
    "allow",
  );
  assert.equal(legalInteractionState({ ...base, readOnlyGuest: true }), "allow");
});

test("mobile and web gate interactions through legalInteractionState and tell guests why sign-in opened", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const gate = read("src/features/map/legal/useLegalGate.ts");
  assert.match(gate, /legalInteractionState\(/);
  assert.match(gate, /state === "wait"\) \{\s+setSnack\(t\.legalChecking\);\s+return true;/);
  assert.match(gate, /legalInteractionState\(\{\s+accountLegalChecked,/);
  assert.match(gate, /\[accountLegalChecked, legalAcceptedAt,/);
  assert.match(gate, /useAccountLegalSync\(\{/);
  for (const path of [
    "src/features/map/screen/useMapScreenAccount.ts",
    "webapp/src/features/map/controller/useCoreController.ts",
  ]) {
    assert.match(read(path), /useLegalGate\(\{/);
  }
  assert.match(read("src/features/auth/AuthGate.tsx"), /<SignInPrompt language=\{authAsk\.language\} reason=\{authAsk\.reason\}/);
  assert.match(read("src/features/map/screen/useMapScreenAccount.ts"), /onRequireAuth\(reason, t\.signInActionNotice\)/);
  // The web prompt names what the action needs from its reason.
  assert.match(read("webapp/src/features/auth/AuthGate.tsx"), /<SignInPrompt reason=\{authAsk\.reason\}/);
  assert.match(read("webapp/src/features/map/controller/useCoreController.ts"), /onRequireAuth\(reason, returnTo\)/);
});

test("the sign-in prompt shows the age line and the Terms and Privacy links above the Google button", () => {
  const prompt = readFileSync(new URL("../webapp/src/features/auth/SignInPrompt.tsx", import.meta.url), "utf8");
  const age = prompt.indexOf("lead={AGE_LINE[language]}");
  assert.ok(age > 0 && age < prompt.indexOf('className="google-sign-in-button"'));
});
