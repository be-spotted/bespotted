// What the "Odbiorcy" section draws. Analytics numbers come aggregated from
// the server (no key in the browser) and cover only people who agreed to
// analytics; content numbers come from our own database. Only counts, never
// a person.
export type RankedCount = { name: string; count: number; posts?: number };

export type FunnelStep = { label: string; count: number };

/** Why a panel has nothing to draw; the section shows one line instead. */
export type PanelGap = "empty" | "notCollected" | "timeout" | "rateLimited" | "error";

export type AudiencePanel =
  | "tiles"
  | "countries"
  | "devices"
  | "browsers"
  | "platforms"
  | "appVersions"
  | "entrySources"
  | "referrers"
  | "events"
  | "funnel";

export type AudienceStats = {
  visitors: number;
  previousVisitors: number | null;
  sessions: number;
  previousSessions: number | null;
  newVisitors: number;
  returningVisitors: number;
  /** Average app session, from the app's session summary; web has none. */
  sessionSeconds: number | null;
  countries: RankedCount[];
  devices: RankedCount[];
  browsers: RankedCount[];
  platforms: RankedCount[];
  appVersions: RankedCount[];
  entrySources: RankedCount[];
  referrers: RankedCount[];
  events: RankedCount[];
  funnel: FunnelStep[];
  gaps: Partial<Record<AudiencePanel, PanelGap>>;
};

/** Our database: every account except the team's, no consent needed. */
export type ContentStats = {
  posts: number;
  replies: number;
  answeredPosts: number;
  medianMinutesToFirstReply: number | null;
  impressions: number;
  opens: number;
  cities: RankedCount[];
  places: RankedCount[];
  topics: RankedCount[];
  hours: RankedCount[];
  weekdays: RankedCount[];
  kinds: RankedCount[];
  signing: RankedCount[];
  media: RankedCount[];
};

export type AudienceState =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "unavailable" }
  | { status: "ready"; data: AudienceStats; sample: boolean };

export type ContentState =
  | { status: "loading" }
  | { status: "error"; error: unknown }
  | { status: "ready"; data: ContentStats };
