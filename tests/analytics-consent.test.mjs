import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  ANALYTICS_CONSENT_STORAGE_KEY,
  isSafeAnalyticsEventName,
  parseAnalyticsConsent,
  sanitizeAnalyticsProperties,
  serializeAnalyticsConsent,
} from "../src/lib/analyticsConsent.ts";

test("analytics remains denied unless the exact device opt-in is stored", () => {
  assert.equal(ANALYTICS_CONSENT_STORAGE_KEY, "bespotted.analytics.consent.v4");
  assert.equal(parseAnalyticsConsent(null), "denied");
  assert.equal(parseAnalyticsConsent("true"), "denied");
  assert.equal(parseAnalyticsConsent("denied"), "denied");
  assert.equal(parseAnalyticsConsent("granted"), "granted");
  assert.equal(serializeAnalyticsConsent(false), "denied");
  assert.equal(serializeAnalyticsConsent(true), "granted");
});

test("analytics event contract accepts snake_case only", () => {
  assert.equal(isSafeAnalyticsEventName("spot_opened"), true);
  assert.equal(isSafeAnalyticsEventName("Spot Opened"), false);
  assert.equal(isSafeAnalyticsEventName("spot-opened"), false);
});

test("analytics property sanitizer removes identifiers and user content", () => {
  assert.deepEqual(
    sanitizeAnalyticsProperties({
      mode: "authenticated",
      user_id: "user_123",
      target_id: "spot_123",
      caption: "private text",
      caption_length: 12,
      profile_name: "A Neighbor",
      query_length: 5,
      topic_count: 2,
      media_url: "https://example.test/private.jpg",
      media_kind: "image",
      media_kilobytes: 1200,
      message_length: 80,
      source: "feed",
      invalid_number: Number.NaN,
    }),
    {
      mode: "authenticated",
      caption_length: 12,
      query_length: 5,
      topic_count: 2,
      media_kind: "image",
      media_kilobytes: 1200,
      message_length: 80,
      source: "feed",
    },
  );
});

test("analytics always removes submitted and reported content", () => {
  const longContent = `contact@example.test https://example.test/${"x".repeat(2_100)}`;
  const input = {
    feedback_content: longContent,
    reported_content: "Reported profile text",
    message: "blocked generic message",
    target_id: "blocked-target-id",
  };
  assert.deepEqual(sanitizeAnalyticsProperties(input), {});
});

test("mobile analytics source stays anonymous and explicit-consent only", () => {
  const analyticsSource = readFileSync(
    new URL("../src/lib/analytics.tsx", import.meta.url),
    "utf8",
  );
  const mapControllerSource = readFileSync(
    new URL("../src/features/map/MapScreen.tsx", import.meta.url),
    "utf8",
  );
  const postHogClientSource = readFileSync(
    new URL("../src/lib/posthogClient.ts", import.meta.url),
    "utf8",
  );
  const analyticsImplementation = `${analyticsSource}\n${postHogClientSource}`;

  assert.doesNotMatch(`${analyticsImplementation}\n${mapControllerSource}`, /\.identify\s*\(/);
  assert.match(analyticsImplementation, /defaultOptIn:\s*false/);
  assert.match(analyticsImplementation, /personProfiles:\s*"never"/);
  assert.match(analyticsImplementation, /captureAppLifecycleEvents:\s*false/);
  assert.match(analyticsImplementation, /nativeCrashes:\s*false/);
  assert.match(analyticsImplementation, /console:\s*false/);
});

test("analytics context wraps the Paper portal host", () => {
  const appRootSource = readFileSync(
    new URL("../src/app/AppRoot.tsx", import.meta.url),
    "utf8",
  );

  assert.match(
    appRootSource,
    /<AnalyticsProvider\b[\s\S]*<AppTheme\b[\s\S]*<\/AppTheme>[\s\S]*<\/AnalyticsProvider>/,
  );
});

test("opted-in events receive the reviewed technical base properties", () => {
  const analyticsSource = readFileSync(
    new URL("../src/lib/analytics.tsx", import.meta.url),
    "utf8",
  );
  const mapSource = readFileSync(
    new URL("../src/features/map/MapScreen.tsx", import.meta.url),
    "utf8",
  );
  const technicalSource = readFileSync(
    new URL("../src/lib/analyticsTechnicalProperties.ts", import.meta.url),
    "utf8",
  );

  for (const property of [
    "app_build",
    "app_version",
    "device_class",
    "is_physical_device",
    "os_major_version",
    "platform",
    "language",
    "theme_mode",
  ]) {
    assert.match(`${analyticsSource}\n${technicalSource}\n${mapSource}`, new RegExp(`\\b${property}\\b`));
  }
});

test("submitted feedback and reports reach PostHog without raw content", () => {
  const analyticsSource = readFileSync(
    new URL("../src/lib/analytics.tsx", import.meta.url),
    "utf8",
  );
  const supportSource = readFileSync(
    new URL("../src/features/moderation/useFeedbackForm.ts", import.meta.url),
    "utf8",
  );
  assert.match(analyticsSource, /captureReportedBug:[\s\S]*captureException\(error/);
  assert.doesNotMatch(supportSource, /feedback_content/);
  assert.match(supportSource, /feedback_submitted[\s\S]*message_length: trimmed\.length/);
  assert.match(supportSource, /category === "bug"[\s\S]*message_length: trimmed\.length/);
  assert.match(supportSource, /category === "idea"[\s\S]*feature_request_submitted[\s\S]*message_length: trimmed\.length/);
  const reportSource = readFileSync(
    new URL("../src/features/moderation/useReportComposer.ts", import.meta.url),
    "utf8",
  );
  assert.match(reportSource, /content_report_submitted[\s\S]*report_reason: reportDraft\.reason/);
  assert.match(reportSource, /report_has_details: Boolean\(input\.details\)/);
  assert.doesNotMatch(reportSource, /reported_content|reportedContent|report_details:/);
});
