import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { parseOnboardingRecord } from "../src/features/onboarding/onboardingState.ts";

test("onboarding requires a complete versioned record", () => {
  const completedAt = "2026-07-10T12:00:00.000Z";
  assert.deepEqual(
    parseOnboardingRecord(
      JSON.stringify({ completedAt, locationEnabled: false, version: 1 }),
    ),
    { completedAt, locationEnabled: false, version: 1 },
  );
  assert.equal(parseOnboardingRecord(null), null);
  assert.equal(parseOnboardingRecord("not-json"), null);
  assert.equal(
    parseOnboardingRecord(JSON.stringify({ completedAt, version: 1 })),
    null,
  );
});

test("analytics consent waits until first-run onboarding is complete", () => {
  const portal = readFileSync(
    new URL("../src/features/map/view/PortalHost.tsx", import.meta.url),
    "utf8",
  );
  const prompt = readFileSync(
    new URL(
      "../src/features/onboarding/AnalyticsConsentPrompt.tsx",
      import.meta.url,
    ),
    "utf8",
  );

  assert.match(
    portal,
    /blocked=\{ctx\.onboardingOpen \|\| !ctx\.accountLegalChecked\}/,
  );
  assert.match(prompt, /!blocked &&\s+analytics\.consentLoaded &&/);
});
