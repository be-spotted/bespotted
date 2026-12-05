import type { AppLanguage } from "../app/types";
import type { ActiveUntilProblem } from "../features/spots/activeUntil";

export type { ActiveUntilProblem };

export type DateTimePickerLabels = {
  calendar: string;
  previousMonth: string;
  nextMonth: string;
  time: string;
  hour: string;
  minute: string;
  done: string;
  badHour: string;
  badMinute: string;
};

export const PICKER_LABELS: Record<AppLanguage, DateTimePickerLabels> = {
  pl: {
    calendar: "Kalendarz",
    previousMonth: "Poprzedni miesiąc",
    nextMonth: "Następny miesiąc",
    time: "Godzina",
    hour: "Godzina",
    minute: "Minuta",
    done: "Gotowe",
    badHour: "Godzina musi być od 00 do 23.",
    badMinute: "Minuty muszą być od 00 do 59.",
  },
  en: {
    calendar: "Calendar",
    previousMonth: "Previous month",
    nextMonth: "Next month",
    time: "Time",
    hour: "Hour",
    minute: "Minute",
    done: "Done",
    badHour: "The hour must be 00 to 23.",
    badMinute: "The minutes must be 00 to 59.",
  },
};

export const COMPOSER_TIME_COPY: Record<
  AppLanguage,
  {
    tonight: string;
    tomorrowMorning: string;
    nextWeek: string;
    activeUntil: string;
    until: (when: string) => string;
    problems: Record<ActiveUntilProblem, string>;
  }
> = {
  pl: {
    tonight: "Dziś wieczorem 18:00",
    tomorrowMorning: "Jutro 09:00",
    nextWeek: "Za tydzień",
    activeUntil: "Aktywny do",
    until: (when) => `do ${when}`,
    problems: {
      too_soon: "Wybierz co najmniej godzinę po publikacji.",
      too_far: "Wpis może być aktywny najwyżej 31 dni.",
    },
  },
  en: {
    tonight: "Tonight 18:00",
    tomorrowMorning: "Tomorrow 09:00",
    nextWeek: "In a week",
    activeUntil: "Active until",
    until: (when) => `until ${when}`,
    problems: {
      too_soon: "Pick at least an hour after publishing.",
      too_far: "A post can be active for up to 31 days.",
    },
  },
};

/** Dates read as in the rest of the app, and weeks start on Monday in both languages. */
export function pickerLocale(language: AppLanguage): { locale: string; weekStart: number } {
  return { locale: language === "pl" ? "pl-PL" : "en-GB", weekStart: 1 };
}

/** A lifetime in words, in the same short units as the feed's time left. */
export function durationLabel(hours: number, language: AppLanguage): string {
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  if (language === "pl") {
    const dayPart = days ? `${days} ${days === 1 ? "dzień" : "dni"}` : "";
    return [dayPart, rest ? `${rest} godz.` : ""].filter(Boolean).join(" ");
  }
  const dayPart = days ? `${days} ${days === 1 ? "day" : "days"}` : "";
  return [dayPart, rest ? `${rest} h` : ""].filter(Boolean).join(" ");
}
