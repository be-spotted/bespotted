import type { AnalyticsPropertyValue } from "./analyticsConsent";

export type SessionEventProperties = Record<string, AnalyticsPropertyValue>;

export type AnalyticsSessionMetrics = {
  activeDurationMs: number;
  activeSinceMs: number | null;
  authEventCount: number;
  bugReportCount: number;
  contentEventCount: number;
  discoveryEventCount: number;
  errorCount: number;
  eventCount: number;
  failedActionCount: number;
  foregroundCount: number;
  imageKilobytes: number;
  imagesPublishedCount: number;
  launchHour: number;
  repliesSentCount: number;
  safetyEventCount: number;
  screenOpenCount: number;
  settingsEventCount: number;
  socialEventCount: number;
  spotsCreatedCount: number;
  startedAtMs: number;
  videoKilobytes: number;
  videoSeconds: number;
  videosPublishedCount: number;
};

const hasPrefix = (event: string, prefixes: readonly string[]) =>
  prefixes.some((prefix) => event.startsWith(prefix));

const finiteNumber = (value: AnalyticsPropertyValue | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;

const durationBucket = (seconds: number) => {
  if (seconds < 30) return "under_30s";
  if (seconds < 120) return "30s_to_2m";
  if (seconds < 600) return "2m_to_10m";
  if (seconds < 1800) return "10m_to_30m";
  return "over_30m";
};

const roundedMegabytes = (kilobytes: number) =>
  Math.round((kilobytes / 1024) * 10) / 10;

export function createAnalyticsSession(now = Date.now()): AnalyticsSessionMetrics {
  return {
    activeDurationMs: 0,
    activeSinceMs: now,
    authEventCount: 0,
    bugReportCount: 0,
    contentEventCount: 0,
    discoveryEventCount: 0,
    errorCount: 0,
    eventCount: 0,
    failedActionCount: 0,
    foregroundCount: 1,
    imageKilobytes: 0,
    imagesPublishedCount: 0,
    launchHour: new Date(now).getHours(),
    repliesSentCount: 0,
    safetyEventCount: 0,
    screenOpenCount: 0,
    settingsEventCount: 0,
    socialEventCount: 0,
    spotsCreatedCount: 0,
    startedAtMs: now,
    videoKilobytes: 0,
    videoSeconds: 0,
    videosPublishedCount: 0,
  };
}

export function pauseAnalyticsSession(
  metrics: AnalyticsSessionMetrics,
  now = Date.now(),
) {
  if (metrics.activeSinceMs === null) return;
  metrics.activeDurationMs += Math.max(0, now - metrics.activeSinceMs);
  metrics.activeSinceMs = null;
}

export function resumeAnalyticsSession(
  metrics: AnalyticsSessionMetrics,
  now = Date.now(),
) {
  if (metrics.activeSinceMs !== null) return;
  metrics.activeSinceMs = now;
  metrics.foregroundCount += 1;
}

export function recordAnalyticsEvent(
  metrics: AnalyticsSessionMetrics,
  event: string,
  properties: SessionEventProperties = {},
) {
  metrics.eventCount += 1;
  if (event === "screen_map_opened" || event.endsWith("_opened")) {
    metrics.screenOpenCount += 1;
  }
  if (hasPrefix(event, ["auth_"])) metrics.authEventCount += 1;
  if (
    hasPrefix(event, [
      "feed_",
      "hub_",
      "location_",
      "map_search_",
      "notification_",
      "saved_spots_",
    ])
  ) {
    metrics.discoveryEventCount += 1;
  }
  if (hasPrefix(event, ["spot_", "reply_", "replies_"])) {
    metrics.contentEventCount += 1;
  }
  if (
    event.includes("_like_") ||
    event.includes("_save_") ||
    event.includes("_share_") ||
    event.includes("_follow_") ||
    event.includes("_block_")
  ) {
    metrics.socialEventCount += 1;
  }
  if (hasPrefix(event, ["settings_"])) metrics.settingsEventCount += 1;
  if (hasPrefix(event, ["content_report_", "feedback_", "moderation_"])) {
    metrics.safetyEventCount += 1;
  }
  if (event.endsWith("_failed") || event.includes("_error_")) {
    metrics.failedActionCount += 1;
  }

  if (event === "reply_sent") metrics.repliesSentCount += 1;
  if (event !== "spot_created") return;
  metrics.spotsCreatedCount += 1;

  const mediaKilobytes = finiteNumber(properties.media_kilobytes);
  const mediaKind = properties.media_kind;
  if (mediaKind === "image") {
    metrics.imagesPublishedCount += 1;
    metrics.imageKilobytes += mediaKilobytes;
  }
  if (mediaKind === "video") {
    metrics.videosPublishedCount += 1;
    metrics.videoKilobytes += mediaKilobytes;
    metrics.videoSeconds += finiteNumber(properties.media_duration_seconds);
  }
}

export const recordAnalyticsError = (metrics: AnalyticsSessionMetrics) => {
  metrics.errorCount += 1;
};

export const recordBugReport = (metrics: AnalyticsSessionMetrics) => {
  metrics.bugReportCount += 1;
};

export function finishAnalyticsSession(
  metrics: AnalyticsSessionMetrics,
  reason: "background" | "consent_withdrawn" | "provider_unmounted",
  now = Date.now(),
): SessionEventProperties {
  pauseAnalyticsSession(metrics, now);
  const sessionSeconds = Math.round(Math.max(0, now - metrics.startedAtMs) / 1000);
  const activeSeconds = Math.round(metrics.activeDurationMs / 1000);
  return {
    active_duration_seconds: activeSeconds,
    auth_event_count: metrics.authEventCount,
    bug_report_count: metrics.bugReportCount,
    content_event_count: metrics.contentEventCount,
    discovery_event_count: metrics.discoveryEventCount,
    duration_bucket: durationBucket(activeSeconds),
    error_count: metrics.errorCount,
    event_count: metrics.eventCount,
    failed_action_count: metrics.failedActionCount,
    foreground_count: metrics.foregroundCount,
    had_content_creation: metrics.spotsCreatedCount + metrics.repliesSentCount > 0,
    had_error: metrics.errorCount > 0,
    image_megabytes_total: roundedMegabytes(metrics.imageKilobytes),
    images_published_count: metrics.imagesPublishedCount,
    launch_hour: metrics.launchHour,
    replies_sent_count: metrics.repliesSentCount,
    safety_event_count: metrics.safetyEventCount,
    screen_open_count: metrics.screenOpenCount,
    session_duration_seconds: sessionSeconds,
    session_end_reason: reason,
    settings_event_count: metrics.settingsEventCount,
    social_event_count: metrics.socialEventCount,
    spots_created_count: metrics.spotsCreatedCount,
    video_megabytes_total: roundedMegabytes(metrics.videoKilobytes),
    video_seconds_total: Math.round(metrics.videoSeconds),
    videos_published_count: metrics.videosPublishedCount,
  };
}
