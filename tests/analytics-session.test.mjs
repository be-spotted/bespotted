import assert from "node:assert/strict";
import test from "node:test";

import {
  createAnalyticsSession,
  finishAnalyticsSession,
  pauseAnalyticsSession,
  recordAnalyticsError,
  recordAnalyticsEvent,
  recordBugReport,
  resumeAnalyticsSession,
} from "../src/lib/analyticsSessionMetrics.ts";
import { sanitizeAnalyticsProperties } from "../src/lib/analyticsConsent.ts";

test("session summary rolls reviewed product activity into one decision event", () => {
  const startedAt = Date.parse("2026-07-15T18:00:00Z");
  const metrics = createAnalyticsSession(startedAt);

  recordAnalyticsEvent(metrics, "screen_map_opened");
  recordAnalyticsEvent(metrics, "map_search_failed", { reason: "no_results" });
  recordAnalyticsEvent(metrics, "spot_created", {
    media_kind: "image",
    media_kilobytes: 1500,
  });
  recordAnalyticsEvent(metrics, "reply_sent", { body_length: 20 });
  recordAnalyticsEvent(metrics, "spot_like_toggled", { liked: true });
  recordAnalyticsEvent(metrics, "feedback_submitted", {
    category: "bug",
    message_length: 80,
  });
  recordAnalyticsError(metrics);
  recordBugReport(metrics);

  pauseAnalyticsSession(metrics, startedAt + 10_000);
  resumeAnalyticsSession(metrics, startedAt + 20_000);
  const summary = finishAnalyticsSession(
    metrics,
    "background",
    startedAt + 40_000,
  );

  assert.deepEqual(
    {
      active_duration_seconds: summary.active_duration_seconds,
      bug_report_count: summary.bug_report_count,
      content_event_count: summary.content_event_count,
      discovery_event_count: summary.discovery_event_count,
      duration_bucket: summary.duration_bucket,
      error_count: summary.error_count,
      event_count: summary.event_count,
      failed_action_count: summary.failed_action_count,
      foreground_count: summary.foreground_count,
      image_megabytes_total: summary.image_megabytes_total,
      images_published_count: summary.images_published_count,
      replies_sent_count: summary.replies_sent_count,
      safety_event_count: summary.safety_event_count,
      screen_open_count: summary.screen_open_count,
      session_duration_seconds: summary.session_duration_seconds,
      social_event_count: summary.social_event_count,
      spots_created_count: summary.spots_created_count,
    },
    {
      active_duration_seconds: 30,
      bug_report_count: 1,
      content_event_count: 3,
      discovery_event_count: 1,
      duration_bucket: "30s_to_2m",
      error_count: 1,
      event_count: 6,
      failed_action_count: 1,
      foreground_count: 2,
      image_megabytes_total: 1.5,
      images_published_count: 1,
      replies_sent_count: 1,
      safety_event_count: 1,
      screen_open_count: 1,
      session_duration_seconds: 40,
      social_event_count: 1,
      spots_created_count: 1,
    },
  );
});

test("session and media aggregates survive the privacy sanitizer", () => {
  assert.deepEqual(
    sanitizeAnalyticsProperties({
      content_event_count: 4,
      media_duration_seconds: 12,
      media_kilobytes: 800,
      media_kind: "video",
      message_length: 40,
      user_age: 24,
      media_url: "https://example.test/private.mp4",
    }),
    {
      content_event_count: 4,
      media_duration_seconds: 12,
      media_kilobytes: 800,
      media_kind: "video",
      message_length: 40,
    },
  );
});
