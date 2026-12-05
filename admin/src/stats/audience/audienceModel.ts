import type {
  AnalyticsBlock,
  AudienceBlocks,
  ContentReport,
  LabelVisitors,
} from "@shared/lib/api/adminAnalyticsTypes";

import type { AudiencePanel, AudienceStats, ContentStats, PanelGap, RankedCount } from "./audienceTypes";

const DEVICES: Record<string, string> = {
  phone: "Telefon",
  desktop: "Komputer",
  tablet: "Tablet",
  tv: "Telewizor",
};
const PLATFORMS: Record<string, string> = { android: "Android", ios: "iOS", web: "Web" };
const BROWSERS: Record<string, string> = {
  none: "Zwykła przeglądarka",
  facebook: "Facebook (w aplikacji)",
  instagram: "Instagram (w aplikacji)",
  webview: "Inna aplikacja",
};
const EVENTS: Record<string, string> = {
  screen_map_opened: "Otwarcie mapy",
  spot_opened: "Otwarcie wpisu",
  spot_placement_started: "Rozpoczęcie wpisu",
  spot_created: "Nowy wpis",
  replies_opened: "Otwarcie odpowiedzi",
  reply_sent: "Nowa odpowiedź",
  spot_like_toggled: "Podziękowanie",
  app_opened: "Wejście na web",
  app_session_summary: "Koniec sesji w aplikacji",
};
const UNKNOWN = "Nieznane";
const OTHER_CITY = "Poza listą miast";
const WEEKDAYS = ["pon", "wt", "śr", "czw", "pt", "sob", "nd"];

const named = (labels: Record<string, string>) => (value: string) =>
  value === "unknown" ? UNKNOWN : (labels[value] ?? value);
export const eventLabel = named(EVENTS);

type Gaps = Partial<Record<AudiencePanel, PanelGap>>;

/** The block's data, or `fallback` with the reason recorded under `panel`. */
function take<T>(block: AnalyticsBlock<T>, panel: AudiencePanel, gaps: Gaps, fallback: T): T {
  if (block.status === "ok") return block.data;
  gaps[panel] = block.status === "unavailable" ? block.reason : block.status;
  return fallback;
}

const ranked = (rows: readonly LabelVisitors[], label: (value: string) => string): RankedCount[] =>
  rows.map((row) => ({ name: label(row.label), count: row.visitors }));

export function audienceStats(blocks: AudienceBlocks): AudienceStats {
  const gaps: Gaps = {};
  const list = (block: AnalyticsBlock<LabelVisitors[]>, panel: AudiencePanel, labels: Record<string, string>) =>
    ranked(take(block, panel, gaps, []), named(labels));
  const summary = take(blocks.summary, "tiles", gaps, null);
  const session = blocks.sessionLength.status === "ok" ? blocks.sessionLength.data : null;
  return {
    visitors: summary?.visitors ?? 0,
    previousVisitors: summary?.previousVisitors ?? null,
    sessions: summary?.sessions ?? 0,
    previousSessions: summary?.previousSessions ?? null,
    newVisitors: summary?.newVisitors ?? 0,
    returningVisitors: summary?.returningVisitors ?? 0,
    sessionSeconds: session?.averageSeconds ?? null,
    countries: list(blocks.countries, "countries", {}),
    devices: list(blocks.devices, "devices", DEVICES),
    browsers: list(blocks.inAppBrowsers, "browsers", BROWSERS),
    platforms: list(blocks.platforms, "platforms", PLATFORMS),
    appVersions: take(blocks.appVersions, "appVersions", gaps, []).map((row) => ({
      name: `${named(PLATFORMS)(row.platform)} ${row.appVersion === "unknown" ? UNKNOWN : row.appVersion}`,
      count: row.visitors,
    })),
    entrySources: list(blocks.entrySources, "entrySources", {}),
    referrers: list(blocks.referrers, "referrers", {}),
    events: take(blocks.topEvents, "events", gaps, []).map((row) => ({
      name: eventLabel(row.event),
      count: row.events,
    })),
    funnel: take(blocks.funnel, "funnel", gaps, []).map((step) => ({
      label: eventLabel(step.event),
      count: step.visitors,
    })),
    gaps,
  };
}

const busiest = (rows: RankedCount[]) => rows.filter((row) => row.count > 0);

export function contentStats(report: ContentReport): ContentStats {
  const { totals } = report;
  return {
    posts: totals.posts,
    replies: totals.replies,
    answeredPosts: totals.answeredPosts,
    medianMinutesToFirstReply: totals.medianMinutesToFirstReply,
    impressions: totals.impressions ?? 0,
    opens: totals.opens ?? 0,
    cities: report.cities.map((row) => ({ name: row.name === "other" ? OTHER_CITY : row.name, count: row.posts })),
    places: report.places.map((row) => ({ name: row.name, count: row.posts })),
    topics: report.topics.map((row) => ({ name: `#${row.topic}`, count: row.posts })),
    hours: busiest(report.hours.map((row) => ({ name: `${row.slot}:00`, count: row.posts }))),
    weekdays: busiest(report.weekdays.map((row) => ({ name: WEEKDAYS[row.slot - 1] ?? String(row.slot), count: row.posts }))),
    kinds: [
      { name: "Zwykłe wpisy", count: totals.normalPosts },
      { name: "Wydarzenia", count: totals.events },
    ],
    signing: [
      { name: "Podpisane", count: totals.signedPosts },
      { name: "Anonimowe", count: totals.anonymousPosts },
    ],
    media: [
      { name: "Zdjęcie", count: totals.photoPosts },
      { name: "Film", count: totals.videoPosts },
      { name: "Bez zdjęcia i filmu", count: totals.posts - totals.photoPosts - totals.videoPosts },
    ],
  };
}
