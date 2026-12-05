import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { appSignInFailureKind } from "../src/features/auth/signInFailure.ts";
import { signInPromptReason } from "../src/features/auth/signInPromptReason.ts";
import { legalDocumentUrl } from "../src/features/map/legal/legalDocuments.ts";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the app's sign-in failures name a lost connection, the rest stay generic", () => {
  assert.equal(appSignInFailureKind(new TypeError("Network request failed")), "offline");
  assert.equal(appSignInFailureKind({ errors: [{ code: "network_error" }] }), "offline");
  assert.equal(appSignInFailureKind({ errors: [{ code: "captcha_invalid" }] }), "unknown");
  assert.equal(appSignInFailureKind(new Error("boom")), "unknown");
  assert.equal(appSignInFailureKind(null), "unknown");
  const flow = source("src/features/auth/useGoogleSignInFlow.ts");
  assert.match(flow, /SIGN_IN_PROMPT_COPY\[language\]\.failures\.offline/);
});

test("the account button opens the plain prompt, an action names what it needs", () => {
  assert.equal(signInPromptReason("account_menu"), null);
  assert.equal(signInPromptReason("top_bar"), null);
  assert.equal(signInPromptReason("own_profile"), null);
  assert.equal(signInPromptReason(undefined), null);
  assert.equal(signInPromptReason("report"), "report");
  assert.equal(signInPromptReason("like"), "like");
});

test("legal links open the published pages, English under its anchor", () => {
  assert.equal(legalDocumentUrl("terms", "pl"), "https://be-spotted.org/terms/");
  assert.equal(legalDocumentUrl("privacy", "en"), "https://be-spotted.org/privacy/#english");
  assert.equal(legalDocumentUrl("childSafety", "pl"), "https://be-spotted.org/child-safety/");
  assert.equal(legalDocumentUrl("report", "en"), "https://be-spotted.org/report/#english");
  assert.match(source("webapp/src/features/legal/LegalLinks.tsx"), /legalDocumentUrl\(document, language\)/);
});

test("guests use the app; an action opens the small sign-in dialog, never a full screen", () => {
  const gate = source("src/features/auth/AuthGate.tsx");
  assert.doesNotMatch(gate, /<Modal|presentationStyle|fullScreen/);
  assert.match(gate, /<MapScreen guest onRequireAuth=\{!isLoaded && authLoadTimedOut \? retryAuth : requireAuth\} \/>/);
  assert.match(gate, /analytics\.capture\("auth_required", \{ reason \}\)/);
  // Every way in shows the prompt first: it carries the age line and links.
  const googleCallers = readdirSync(new URL("../src", import.meta.url), { recursive: true })
    .filter((path) => /\.tsx?$/.test(path) && /useGoogleSignInFlow\(/.test(source(`src/${path}`)))
    .map((path) => path.split("\\").join("/"))
    .sort();
  assert.deepEqual(googleCallers, ["features/auth/SignInPrompt.tsx", "features/auth/useGoogleSignInFlow.ts"].sort());
});

test("the sign-in prompt shows the age line and Terms and Privacy before the Google button", () => {
  const prompt = source("src/features/auth/SignInPrompt.tsx");
  assert.match(prompt, /<Dialog\s+title=\{copy\.title\}/);
  const age = prompt.indexOf('lead={AGE_LINE[language]} documents={["terms", "privacy"]}');
  assert.ok(age > 0 && age < prompt.indexOf("<GoogleSignInButton"));
  // "Report without an account" is a quiet text action beside "Not now".
  assert.match(prompt, /tertiary=\{\s*reason === "report"\s*\? \{ label: LEGAL_LINK_LABEL\[language\]\.report, onPress: \(\) => void Linking\.openURL\(legalDocumentUrl\("report", language\)\)/);
  assert.match(prompt, /secondary=\{\{ label: copy\.dismiss, onPress: onClose \}\}/);
});

test("the first-run analytics card is docked with two equal choices and never says anonymous", () => {
  const card = source("src/features/onboarding/AnalyticsConsentPrompt.tsx");
  assert.match(card, /<Dialog\s+docked/);
  assert.match(card, /equalActions/);
  assert.match(card, /secondary=\{\{ label: copy\.refuse,[^}]*choose\(false\)/);
  assert.match(card, /primary=\{\{ label: copy\.allow,[^}]*choose\(true\)/);
  assert.match(card, /documents=\{\["terms", "privacy", "childSafety"\]\}/);
  assert.match(card, /AGE_LINE\[language\]/);
  assert.doesNotMatch(card, /anonim|anonymous/i);
  assert.doesNotMatch(card, /setConsent\(true\)/);
});

test("the rules step sends the age only from its own switch", () => {
  const gate = source("src/features/map/legal/useLegalGate.ts");
  assert.match(gate, /const acceptLegal = async \(ageConfirmed: boolean\) => \{\s+if \(!ageConfirmed\) return;/);
  assert.doesNotMatch(gate, /ageConfirmed: true/);
  const step = source("src/features/map/legal/RulesStep.tsx");
  assert.match(step, /useState\(false\)/);
  assert.match(step, /disabled: \(!guest && !ageConfirmed\) \|\| accepting/);
  assert.match(step, /ctx\.acceptLegal\(ageConfirmed\)/);
  assert.match(step, /<Switch checked=\{ageConfirmed\} label=\{AGE_CONFIRM\[language\]\} onChange=\{setAgeConfirmed\} \/>/);
  assert.match(step, /documents=\{\["terms", "privacy", "childSafety"\]\}/);
  assert.match(source("webapp/src/features/legal/LegalSheet.tsx"), /ctx\.acceptLegal\(ageConfirmed\)/);
  const slot = source("src/features/map/slots/LegalSlot.tsx");
  assert.match(slot, /reading \? <LegalSheet ctx=\{ctx\} \/> : <RulesStep ctx=\{ctx\} \/>/);
});

test("the app root mounts one ToastHost and one AlertHost", () => {
  const root = source("src/app/AppRoot.tsx");
  assert.equal(root.match(/<AppOverlays\b/g)?.length, 1);
  const overlays = source("src/app/AppOverlays.tsx");
  assert.match(overlays, /<ToastHost items=\{toast\.items\} onDone=\{toast\.done\} \/>/);
  assert.match(overlays, /<AlertHost language=\{language\} \/>/);
});

test("reports, blocks and the ban statement use the one dialog family", () => {
  const screen = source("src/features/map/MapScreen.tsx");
  assert.match(screen, /alert: Alert\.alert, openChoice: reportReasonChoice\(t\.cancel\)/);
  assert.match(source("src/features/map/screen/useMapScreenAccount.ts"), /useAccountRestrictionDialog\(\{ language, alert: \(title, message, buttons\) => UiAlert\.alert\(title, message, buttons\)/);
  const report = source("src/features/moderation/ReportSheet.tsx");
  assert.match(report, /<Dialog/);
  assert.match(report, /label: t\.reportSend/);
  assert.match(report, /draft\.illegal \?[\s\S]*<Switch checked=\{goodFaith\}/);
  assert.doesNotMatch(report, /react-native-paper/);
});
