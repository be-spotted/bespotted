import type { AppLanguage } from "../../app/types";
import { countLabel } from "../../i18n/plural";
import type { SpotCity } from "../../lib/api/types";
import { postCountLabel } from "./spotPin";

// The feed panel at the country level: one row per city with live posts, the
// person's own city first, then the nearest. Never ranked by popularity.
export const COUNTRY_PANEL_COPY = {
  pl: {
    title: "Polska teraz",
    emptyTitle: "W żadnym mieście nic teraz nie ma",
    emptyHint: "Zajrzyj później albo przybliż mapę na swoją okolicę.",
    loading: "Ładowanie miast",
    noText: "Wpis bez tekstu",
    openCity: (name: string) => `Pokaż ${name} na mapie`,
  },
  en: {
    title: "Poland now",
    emptyTitle: "Nothing is live in any city right now",
    emptyHint: "Look again later, or zoom the map in on your area.",
    loading: "Loading cities",
    noText: "Post without text",
    openCity: (name: string) => `Show ${name} on the map`,
  },
} as const;

const KM_PER_DEGREE = 111.32;

const distanceKm = (city: Pick<SpotCity, "latitude" | "longitude">, [longitude, latitude]: [number, number]) =>
  Math.hypot(
    (city.latitude - latitude) * KM_PER_DEGREE,
    (city.longitude - longitude) * KM_PER_DEGREE * Math.cos((latitude * Math.PI) / 180),
  );

// Nearest to the anchor first, so the person's own city leads; ties by name.
export function citiesInOrder<T extends Pick<SpotCity, "name" | "latitude" | "longitude" | "count">>(
  cities: readonly T[],
  anchor: [number, number],
): T[] {
  return cities
    .filter((city) => city.count > 0)
    .map((city) => ({ city, km: distanceKm(city, anchor) }))
    .sort((a, b) => a.km - b.km || (a.city.name < b.city.name ? -1 : a.city.name > b.city.name ? 1 : 0))
    .map(({ city }) => city);
}

const eventsLabel = (count: number, language: AppLanguage) =>
  language === "pl"
    ? countLabel(count, { one: "wydarzenie", few: "wydarzenia", many: "wydarzeń" })
    : `${count} ${count === 1 ? "event" : "events"}`;

// "12 wpisów · 2 wydarzenia dziś · 5 w tym tygodniu"; event parts only when
// above zero, and the week part only when it adds events after today.
export function cityCountsLine(
  city: Pick<SpotCity, "count" | "eventsToday" | "eventsWeek">,
  language: AppLanguage,
): string {
  const today = language === "pl" ? "dziś" : "today";
  const week = language === "pl" ? "w tym tygodniu" : "this week";
  // Capped like the city's square, so the row and the square read the same.
  const parts = [city.count > 999 ? postCountLabel(999, language).replace("999", "999+") : postCountLabel(city.count, language)];
  if (city.eventsToday > 0) parts.push(`${eventsLabel(city.eventsToday, language)} ${today}`);
  if (city.eventsWeek > city.eventsToday) {
    parts.push(city.eventsToday > 0 ? `${city.eventsWeek} ${week}` : `${eventsLabel(city.eventsWeek, language)} ${week}`);
  }
  return parts.join(" · ");
}
