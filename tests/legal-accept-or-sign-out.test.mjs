import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// The owner, 2026-12-02: rules are accepted or the account is not used.
test("leaving the rules step signs the account out, on the app and the web", () => {
  const app = read("src/features/map/legal/RulesStep.tsx");
  assert.match(app, /signOutAndForget\(ctx\.clerk, ctx\.currentUserId\)/);
  assert.match(app, /onClose=\{guest \? close : decline\}/);
  assert.match(app, /label: t\.legalDecline, onPress: decline/);
  const web = read("webapp/src/features/legal/LegalSheet.tsx");
  assert.match(web, /signOutAndForget\(ctx\.clerk, ctx\.currentUserId\)/);
  assert.match(web, /onClose=\{reading \? close : decline\}/);
  assert.match(web, /label: t\.legalDecline, onClick: decline/);
  const copy = read("src/i18n/copyAccount.ts");
  assert.match(copy, /legalDecline: "Anuluj i wyloguj"/);
  assert.match(copy, /legalDecline: "Cancel and sign out"/);
});
