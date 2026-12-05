import type { AppLanguage, Spot, SpotVisibility, SpotWithMetrics } from "../../app/types";
import { COPY } from "../../i18n/copy";
import { formatDate, formatDateTime, formatRelativeAge, localeFor } from "../../lib/dateFormat";
import { eventTag, eventWhenLabel } from "../spots/eventTime";
import { MAP_COPY } from "./mapCopy";

// Made on first use: a number format costs the app's start about 6 ms each.
const KM_FORMATS: Partial<Record<AppLanguage, Intl.NumberFormat>> = {};
const kmFormat = (language: AppLanguage) =>
  (KM_FORMATS[language] ??= new Intl.NumberFormat(localeFor(language), { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

// A finite distance in the reader's number format: "250 m", "1,0 km" in
// Polish, "1.0 km" in English. Every client surface uses this one.
export const formatDistance = (distanceKm: number, language: AppLanguage) =>
  distanceKm < 1 ? `${Math.round(distanceKm * 1000)} m` : `${kmFormat(language).format(distanceKm)} km`;

export function createSpotFormatters(language: AppLanguage, now: () => number = Date.now) {
  const t = { ...COPY[language], ...MAP_COPY[language] };
  const locale = localeFor(language);

  // One short form for every absolute moment: "12 lis, 20:55".
  const formatMoment = (value: string | null | undefined, fallback: string) => {
    if (!value) return "";
    return formatDateTime(value, locale, now()) || fallback;
  };

  return {
    profileLocale: locale,
    formatProfileSpotDate: (value: string) => formatDate(value, locale, "date"),
    formatFeedTimestamp: (value: string) =>
      formatRelativeAge(new Date(value).getTime(), now(), locale, {
        now: t.timeNow,
        hoursSuffix: t.timeHoursSuffix,
      }),
    formatDetailTimestamp: (value: string) => formatMoment(value, ""),
    formatMeetupTime: (value?: string | null) => formatMoment(value, value ?? ""),
    formatEventTag: (spot: Pick<Spot, "isMeetup" | "meetupAt" | "meetupStartsAt" | "expiresAt">, at = now()) =>
      eventTag(spot, t.meetupLabel, language, at),
    formatEventWhen: (spot: Pick<Spot, "isMeetup" | "meetupAt" | "meetupStartsAt">) =>
      eventWhenLabel(spot, language, now()),
    formatExpiresAt: (value?: string | null) => formatMoment(value, ""),
    visibilityLabelFor: (visibility?: SpotVisibility | null) =>
      visibility === "followers" ? t.composerFollowers : t.composerPublic,
    formatSpotDistance: (spot: Pick<SpotWithMetrics, "distanceKm">) => {
      if (!Number.isFinite(spot.distanceKm)) return t.distanceUnavailable;
      return `${formatDistance(spot.distanceKm, language)}${t.distanceAwaySuffix}`;
    },
    formatFeedDistance: (spot: Pick<SpotWithMetrics, "distanceKm">) => {
      if (!Number.isFinite(spot.distanceKm)) return t.noDistance;
      return formatDistance(spot.distanceKm, language);
    },
  };
}
