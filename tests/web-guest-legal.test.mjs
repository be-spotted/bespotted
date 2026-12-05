import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { guestLegalAcceptedAt } = await import("../src/features/map/legal/guestLegalAcceptance.ts");
const { CURRENT_LEGAL_VERSION, CURRENT_PRIVACY_VERSION, LEGAL_MINIMUM_AGE } = await import("../src/lib/accountLegal.ts");
const { COPY } = await import("../src/i18n/copy.ts");
const { SIGN_IN_PROMPT_COPY, signInPromptLine } = await import("../src/i18n/signInPromptCopy.ts");

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const record = (overrides = {}) =>
  JSON.stringify({
    acceptedAt: "2026-11-22T13:38:13.256Z",
    ageConfirmed: true,
    legalVersion: CURRENT_LEGAL_VERSION,
    privacyVersion: CURRENT_PRIVACY_VERSION,
    minimumAge: LEGAL_MINIMUM_AGE,
    ...overrides,
  });

test("a guest who accepted the current rules on this device reads as accepted", () => {
  assert.equal(guestLegalAcceptedAt(record()), "2026-11-22T13:38:13.256Z");
  assert.equal(guestLegalAcceptedAt(null), null);
  assert.equal(guestLegalAcceptedAt("not json"), null);
  assert.equal(guestLegalAcceptedAt("null"), null);
  assert.equal(guestLegalAcceptedAt(record({ legalVersion: "terms-old" })), null);
  assert.equal(guestLegalAcceptedAt(record({ privacyVersion: "privacy-old" })), null);
  assert.equal(guestLegalAcceptedAt(record({ minimumAge: 13 })), null);
  assert.equal(guestLegalAcceptedAt(record({ ageConfirmed: false })), null);
  assert.equal(guestLegalAcceptedAt(record({ acceptedAt: "soon" })), null);
});

test("a guest's legal status stays apart from the account's acceptance", () => {
  const gate = read("../src/features/map/legal/useLegalGate.ts");
  assert.match(gate, /const guestLegalAcceptedAt = useGuestLegalAcceptance\(readOnlyGuest, AsyncStorage\);/);
  // legalAcceptedAt opens the analytics card and allows gated actions, so a
  // guest's device record never feeds it.
  assert.doesNotMatch(gate, /setLegalAcceptedAt\(guestLegalAcceptedAt/);
  const settings = read("../webapp/src/features/settings/SettingsPrivacyPage.tsx");
  assert.match(settings, /ctx\.readOnlyGuest \? ctx\.guestLegalAcceptedAt : ctx\.legalAcceptedAt/);
  assert.match(settings, /ctx\.readOnlyGuest \? t\.legalStatusGuest : t\.legalStatusMissing/);
  for (const language of ["pl", "en"]) {
    assert.ok(COPY[language].legalStatusGuest);
    assert.doesNotMatch(COPY[language].legalStatusGuest, /[\u2013\u2014]/);
  }
});

test("the legal sheet never asks a guest to sign in", () => {
  const sheet = read("../webapp/src/features/legal/LegalSheet.tsx");
  assert.match(sheet, /const reading = guest \|\| \(!ctx\.legalGateOpen && !!acceptedAt\);/);
  assert.doesNotMatch(sheet, /signInToAcceptLegal|requireAuth/);
  assert.match(sheet, /primary=\{reading \? \{ label: SETTINGS_COPY\[ctx\.language\]\.close, onClick: close \}/);
  assert.match(sheet, /secondary=\{reading \? undefined/, "one way out, no Not now next to Close");
});

test("a guest's feedback opens the sign-in prompt with its own line", () => {
  assert.match(read("../src/features/moderation/useFeedbackForm.ts"), /input\.requireAuth\("beta_feedback"\)/);
  for (const language of ["pl", "en"]) {
    const line = signInPromptLine(language, "beta_feedback");
    assert.notEqual(line, SIGN_IN_PROMPT_COPY[language].fallback);
    assert.doesNotMatch(line, /[\u2013\u2014]/);
  }
  assert.equal(signInPromptLine("pl", "beta_feedback"), "Żeby wysłać opinię, potrzebujesz konta.");
  // Every entry (Settings row, account menu, rail, the caption after the feed)
  // goes through the one openFeedback, which passes that reason.
  assert.match(read("../webapp/src/features/settings/SettingsSheet.tsx"), /onClick=\{\(\) => ctx\.openFeedback\(\)\}/);
  assert.match(read("../webapp/src/features/shell/AccountMenu.tsx"), /run: \(\) => ctx\.openFeedback\(\)/);
  assert.match(read("../webapp/src/features/map/FeedEndNote.tsx"), /onClick=\{\(\) => ctx\.openFeedback\(\)\}/);
});
