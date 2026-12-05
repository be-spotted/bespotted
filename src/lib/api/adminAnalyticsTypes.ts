/** Ranges the analytics endpoints accept, in Warsaw days. */
export const ANALYTICS_RANGES = [7, 14, 30, 60, 90] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

/**
 * One block of the audience view. `notCollected` means the property is never
 * sent (GeoIP is off, the web sends no user agent), so no query runs.
 */
export type AnalyticsBlock<T> =
  | { status: "ok"; data: T }
  | { status: "empty" }
  | { status: "unavailable"; reason: "timeout" | "rateLimited" | "error" }
  | { status: "notCollected" };

/** Unique over the whole range, and over the same number of days before it. */
export type AudienceSummary = {
  visitors: number;
  previousVisitors: number;
  sessions: number;
  previousSessions: number;
  newVisitors: number;
  returningVisitors: number;
};
export type VisitorDay = {
  day: string;
  visitors: number;
  appSessions: number;
  webVisits: number;
};
export type NewReturningDay = { day: string; newVisitors: number; returningVisitors: number };
/** `label` is `unknown` when the property was not sent. */
export type LabelVisitors = { label: string; visitors: number };
export type PlatformVersion = { platform: string; appVersion: string; visitors: number };
export type EventCount = { event: string; events: number; visitors: number };
export type FunnelStep = { event: string; visitors: number };
export type SessionLength = {
  sessions: number;
  averageSeconds: number;
  medianSeconds: number;
  averageActiveSeconds: number;
};

export type AudienceBlocks = {
  summary: AnalyticsBlock<AudienceSummary>;
  daily: AnalyticsBlock<VisitorDay[]>;
  newReturning: AnalyticsBlock<NewReturningDay[]>;
  devices: AnalyticsBlock<LabelVisitors[]>;
  operatingSystems: AnalyticsBlock<LabelVisitors[]>;
  browsers: AnalyticsBlock<LabelVisitors[]>;
  inAppBrowsers: AnalyticsBlock<LabelVisitors[]>;
  platforms: AnalyticsBlock<LabelVisitors[]>;
  appVersions: AnalyticsBlock<PlatformVersion[]>;
  entrySources: AnalyticsBlock<LabelVisitors[]>;
  referrers: AnalyticsBlock<LabelVisitors[]>;
  cities: AnalyticsBlock<LabelVisitors[]>;
  countries: AnalyticsBlock<LabelVisitors[]>;
  topEvents: AnalyticsBlock<EventCount[]>;
  funnel: AnalyticsBlock<FunnelStep[]>;
  sessionLength: AnalyticsBlock<SessionLength>;
};

/**
 * PostHog numbers: only people who agreed to analytics, counted as anonymous
 * installs. `configured: false` means the server has no read key yet.
 */
export type AudienceReport = {
  days: number;
  population: "analyticsOptIn";
  visitor: "anonymousInstall";
  timeZone: "Europe/Warsaw";
} & ({ configured: false; blocks: null } | { configured: true; blocks: AudienceBlocks });

export type AreaCount = { name: string; posts: number; replies: number };
/** `slot` is the hour 0-23 or the ISO weekday 1 (Monday) to 7. */
export type SlotCount = { slot: number; posts: number };

/** Our own database: every account except the team's. */
export type ContentReport = {
  days: number;
  timeZone: "Europe/Warsaw";
  teamAccountsExcluded: number;
  /** City is the nearest of a built-in list within `cityRadiusKm`, else `other`. */
  cityMethod: "nearestBuiltInCity";
  cityRadiusKm: number;
  totals: {
    posts: number;
    replies: number;
    events: number;
    normalPosts: number;
    anonymousPosts: number;
    signedPosts: number;
    photoPosts: number;
    videoPosts: number;
    answeredPosts: number;
    medianMinutesToFirstReply: number | null;
    impressions?: number;
    opens?: number;
  };
  cities: AreaCount[];
  hours: SlotCount[];
  weekdays: SlotCount[];
  topics: { topic: string; posts: number }[];
  /** Custom place hubs; circles can nest, so a post may count in more than one. */
  places: AreaCount[];
  accounts: { accounts: number; analyticsConsentSaved: number };
};
