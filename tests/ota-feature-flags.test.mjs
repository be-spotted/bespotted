import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DEFAULT_OPERATIONAL_FLAGS,
  parseOperationalFlags,
} from "../src/lib/featureFlags.ts";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("operational flags use existing behavior as the offline default", () => {
  assert.deepEqual(DEFAULT_OPERATIONAL_FLAGS, {
    feedbackEnabled: true,
    spotCreationEnabled: true,
    directMessagesEnabled: false,
  });
  // An API from before private messages sends no flag for them: they stay off.
  assert.deepEqual(
    parseOperationalFlags({
      feedbackEnabled: false,
      spotCreationEnabled: true,
    }),
    { feedbackEnabled: false, spotCreationEnabled: true, directMessagesEnabled: false },
  );
  assert.equal(
    parseOperationalFlags({
      feedbackEnabled: true,
      spotCreationEnabled: true,
      directMessagesEnabled: true,
    }).directMessagesEnabled,
    true,
  );
  assert.equal(
    parseOperationalFlags({
      feedbackEnabled: true,
      spotCreationEnabled: true,
      directMessagesEnabled: "true",
    }).directMessagesEnabled,
    false,
  );
  assert.equal(parseOperationalFlags({ feedbackEnabled: false }), null);
  assert.equal(parseOperationalFlags("invalid"), null);
});

test("remote PostHog flags remain behind explicit analytics consent", () => {
  const analytics = source("src/lib/analytics.tsx");
  const client = source("src/lib/posthogClient.ts");

  assert.match(analytics, /desiredConsentRef\.current !== "granted"/);
  assert.match(analytics, /client=\{clientRef\.current\}/);
  assert.match(analytics, /enabled=\{clientReady && consent === "granted"\}/);
  assert.match(client, /disableRemoteFeatureFlags:\s*false/);
  assert.match(client, /preloadFeatureFlags:\s*false/);
});

test("Expo Update is pinned to the Bespotted project and release channels", () => {
  const appConfig = source("app.config.ts");
  const packageJson = JSON.parse(source("package.json"));
  const publisher = source("scripts/publish-ota-update.mjs");

  assert.equal(packageJson.dependencies["expo-updates"], "~56.0.23");
  assert.match(appConfig, /8a468943-5ae4-40ef-bbbf-1e94b1bd2594/);
  assert.match(appConfig, /runtimeVersion:\s*\{ policy: "nativeVersion" \}/);
  assert.match(appConfig, /productionRelease[\s\S]*"production"/);
  assert.match(appConfig, /qaRelease \|\| performanceBuild[\s\S]*"staging"/);
  assert.match(publisher, /BESPOTTED_OTA_BASE_COMMIT/);
  assert.match(publisher, /OTA publication requires a clean worktree/);
  assert.match(publisher, /branch !== "production"/);
  assert.match(publisher, /"--environment",\s*"production"/);
  assert.match(publisher, /BESPOTTED_IGNORE_LOCAL_ENV: "1"/);
  assert.match(publisher, /update:republish/);
  assert.match(publisher, /BESPOTTED_OTA_GROUP_ID/);
  assert.match(publisher, /EAS_CLI_PACKAGE = "eas-cli@21\.0\.1"/);
  assert.doesNotMatch(publisher, /eas-cli@latest/);
});

test("first-party kill switches are enforced by the API and exposed to mobile", () => {
  const server = source("backend/src/server.rs");
  const spotCreation = source("backend/src/routes/spot_creation.rs");
  const feedback = source("backend/src/routes/feedback.rs");
  const provider = source("src/lib/OperationalFlagsProvider.tsx");
  const publishing = source("src/features/map/composer/publishLogic.ts");
  const support = source("src/features/moderation/useFeedbackForm.ts");

  assert.match(source("backend/src/ip_rate_limit.rs"), /"\/api\/runtime-config"/);
  assert.match(spotCreation, /spot_creation_enabled/);
  assert.match(feedback, /feedback_enabled/);
  assert.match(provider, /\/api\/runtime-config/);
  assert.match(publishing, /error\.code === "feature_disabled"/);
  assert.match(support, /error\.code === "feature_disabled"/);
});
