import type { AppLanguage } from "@shared/app/types";
import { languageForLocale } from "@shared/i18n/languageForLocale";
import { SETTINGS_STORE } from "@shared/lib/configConstants";

// The saved choice comes first, so the first render already has the right
// language and the map style picked at boot matches the one the screen asks for.
export const defaultAppLanguage = (): AppLanguage => {
  try {
    const { language } = JSON.parse(window.localStorage.getItem(SETTINGS_STORE) ?? "{}") as {
      language?: unknown;
    };
    if (language === "pl" || language === "en") return language;
  } catch {}
  return languageForLocale(navigator.language.split("-")[0]);
};
