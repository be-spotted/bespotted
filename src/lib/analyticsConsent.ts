export const ANALYTICS_CONSENT_STORAGE_KEY =
  "bespotted.analytics.consent.v4";

export type AnalyticsConsentPreference = "granted" | "denied";
export type AnalyticsPropertyValue = string | number | boolean | null;

const SAFE_AGGREGATE_KEYS = new Set([
  "body_length",
  "caption_length",
  "content_event_count",
  "has_message",
  "media_duration_seconds",
  "media_kilobytes",
  "media_kind",
  "message_length",
  "query_length",
  "topic_count",
]);

const SENSITIVE_PROPERTY_KEY =
  /(^|_)(account|actor|author|authorization|avatar|bio|body|caption|clerk|content|coordinate|coordinates|description|email|handle|id|ids|latitude|longitude|media|message|name|profile|query|reply|spot|text|token|topic|url|user)($|_)/;

export function parseAnalyticsConsent(
  storedValue: string | null | undefined,
): AnalyticsConsentPreference {
  return storedValue === "granted" ? "granted" : "denied";
}

export function serializeAnalyticsConsent(granted: boolean) {
  return granted ? "granted" : "denied";
}

export function isSafeAnalyticsEventName(event: string) {
  return /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(event);
}

export function sanitizeAnalyticsProperties(
  properties?: Record<string, AnalyticsPropertyValue>,
) {
  if (!properties) return undefined;

  const safe: Record<string, AnalyticsPropertyValue> = {};
  for (const [key, value] of Object.entries(properties)) {
    const normalizedKey = key.trim().toLowerCase();
    if (!isSafeAnalyticsEventName(normalizedKey)) continue;
    if (
      !SAFE_AGGREGATE_KEYS.has(normalizedKey) &&
      SENSITIVE_PROPERTY_KEY.test(normalizedKey)
    ) {
      continue;
    }
    if (typeof value === "number" && !Number.isFinite(value)) continue;
    if (
      typeof value === "string" &&
      (value.length > 80 || value.includes("@") || /^https?:\/\//i.test(value))
    ) {
      continue;
    }
    safe[normalizedKey] = value;
  }

  return safe;
}
