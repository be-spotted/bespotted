import type { AudienceStats } from "./audienceTypes";

// Made-up numbers that only show the layout while the server has no analytics
// key. The page labels them as an example wherever they are drawn.
export const AUDIENCE_SAMPLE: AudienceStats = {
  visitors: 412,
  previousVisitors: 288,
  sessions: 1036,
  previousSessions: 790,
  newVisitors: 251,
  returningVisitors: 161,
  sessionSeconds: 312,
  countries: [],
  devices: [
    { name: "Telefon", count: 301 },
    { name: "Komputer", count: 98 },
    { name: "Tablet", count: 13 },
  ],
  browsers: [
    { name: "Zwykła przeglądarka", count: 214 },
    { name: "Instagram (w aplikacji)", count: 41 },
    { name: "Facebook (w aplikacji)", count: 13 },
  ],
  platforms: [
    { name: "Web", count: 268 },
    { name: "Android", count: 144 },
  ],
  appVersions: [
    { name: "Android 1.4.2", count: 97 },
    { name: "Android 1.4.1", count: 38 },
    { name: "iOS 1.4.2", count: 9 },
  ],
  events: [
    { name: "Otwarcie mapy", count: 2210 },
    { name: "Otwarcie wpisu", count: 1288 },
    { name: "Podziękowanie", count: 344 },
    { name: "Nowa odpowiedź", count: 61 },
    { name: "Nowy wpis", count: 44 },
  ],
  entrySources: [
    { name: "plakat_c13", count: 58 },
    { name: "landing", count: 31 },
  ],
  referrers: [
    { name: "instagram", count: 77 },
    { name: "direct", count: 52 },
  ],
  funnel: [
    { label: "Otwarcie mapy", count: 412 },
    { label: "Otwarcie wpisu", count: 288 },
    { label: "Rozpoczęcie wpisu", count: 61 },
    { label: "Nowy wpis", count: 44 },
  ],
  gaps: { countries: "notCollected" },
};
