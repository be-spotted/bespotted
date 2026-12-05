export const DEMO_STORE = "bespotted.demo.spots.v1";
export const DEMO_REPLIES_STORE = "bespotted.demo.replies.v1";
export const DEMO_FOLLOWS_STORE = "bespotted.demo.follows.v1";
export const DEMO_SAVED_SPOTS_STORE = "bespotted.demo.savedSpots.v1";
export const SPOTS_CACHE_STORE = "bespotted.spots.cache.v1";
export const PENDING_SPOT_DELETES_STORE = "bespotted.spots.pendingDeletes.v1";
export const SETTINGS_STORE = "bespotted.settings.v2";
// First-run theme until the user picks one in settings.
export const DEFAULT_THEME_MODE = "oled" as const;
export const ONBOARDING_STORE = "bespotted.onboarding.v1";
export const LEGAL_ACCEPTANCE_STORE = "bespotted.legal.acceptance.v1";
export const legalAcceptanceStoreKey = (userId: string) =>
  `${LEGAL_ACCEPTANCE_STORE}.${userId}`;
export const CONTACT_EMAIL = "kontakt@be-spotted.org";
// The first launch is the PWR campus, so the first map frame opens there and a
// visitor sees its posts before sharing a location.
export const INITIAL_CENTER: [number, number] = [17.0617, 51.1079];
export const INITIAL_MAP_ZOOM = 13.5;
// The server clamps a lifetime to 1 hour through 31 days.
export const MAX_SPOT_TTL_HOURS = 31 * 24;
export const DEFAULT_SPOT_TTL_HOURS = MAX_SPOT_TTL_HOURS;
export const SPOT_TTL_OPTIONS = [
  { label: "12 h", labelKey: "spotTtl12h", hours: 12 },
  { label: "1 day", labelKey: "spotTtl1d", hours: 24 },
  { label: "3 days", labelKey: "spotTtl3d", hours: 72 },
  { label: "2 weeks", labelKey: "spotTtl2w", hours: 14 * 24 },
  { label: "1 month", labelKey: "spotTtl1m", hours: MAX_SPOT_TTL_HOURS },
];
export const SPOT_PAGE_SIZE = 80;
export const SPOTS_CACHE_LIMIT = 120;
export const MIN_SEARCH_QUERY_LENGTH = 2;
export const MIN_PLACE_SUGGEST_QUERY_LENGTH = 3;
export const PLACE_SUGGESTION_LIMIT = 10;
export const SPOT_SUGGESTION_LIMIT = 10;
export const SEARCH_SUGGESTION_LIMIT = 20;
export const NOTIFICATION_POLL_MS = 45000;
export const PLACE_SEARCH_COUNTRY_CODE = "PL";
export const NEARBY_HUB_ID = "nearby";
export const MEETUPS_HUB_ID = "meetups";
export const LOCAL_HUB_RADIUS_KM = 8;
export const DISCOVERY_RADIUS_KM = 55;
export const FEED_ZONE_HERE_KM = 0.3;
export const FEED_ZONE_CLOSE_KM = 1;
