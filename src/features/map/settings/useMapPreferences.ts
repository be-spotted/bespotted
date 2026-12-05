import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

import type { AppLanguage, AppThemeMode, MapProviderId } from "../../../app/types";
import { defaultAppLanguage } from "../../../i18n/defaultAppLanguage";
import { SETTINGS_STORE } from "../../../lib/configConstants";
import { mapProviderIdForTheme } from "../mapTheme";
import type { TrackEvent } from "../session/useMapSession";
import { resolveStoredSettings, type StoredSettings } from "./storedSettings";

export type MapPreferencesInput = {
  dark: boolean;
  themeMode: AppThemeMode;
  setThemeMode: (mode: AppThemeMode) => void;
  providers: readonly { id: MapProviderId }[];
};

export function useMapPreferences({
  dark,
  themeMode,
  setThemeMode,
  providers,
}: MapPreferencesInput) {
  const [language, setLanguage] = useState<AppLanguage>(defaultAppLanguage);
  const [mapProviderId, setMapProviderId] = useState<MapProviderId>(() =>
    mapProviderIdForTheme(themeMode, dark),
  );
  const [hideOfficialPosts, setHideOfficialPosts] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_STORE)
      .then((value) => {
        const stored = resolveStoredSettings(
          value,
          providers.map((provider) => provider.id),
          dark,
        );
        if (stored.language) setLanguage(stored.language);
        if (stored.themeMode) setThemeMode(stored.themeMode);
        if (stored.mapProviderId) setMapProviderId(stored.mapProviderId);
        if (stored.hideOfficialPosts !== undefined) setHideOfficialPosts(stored.hideOfficialPosts);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (themeMode === "system") setMapProviderId(mapProviderIdForTheme(themeMode, dark));
  }, [dark, themeMode]);

  const save = (next: StoredSettings) =>
    AsyncStorage.setItem(
      SETTINGS_STORE,
      JSON.stringify({ mapProviderId, language, themeMode, hideOfficialPosts, ...next }),
    );

  return {
    language,
    mapProviderId,
    hideOfficialPosts,
    changeMapProvider: async (providerId: MapProviderId) => {
      setMapProviderId(providerId);
      await save({ mapProviderId: providerId });
    },
    changeLanguage: async (nextLanguage: AppLanguage) => {
      setLanguage(nextLanguage);
      await save({ language: nextLanguage });
    },
    changeThemeMode: async (nextThemeMode: AppThemeMode) => {
      const nextMapProviderId = mapProviderIdForTheme(nextThemeMode, dark);
      setThemeMode(nextThemeMode);
      setMapProviderId(nextMapProviderId);
      await save({ themeMode: nextThemeMode, mapProviderId: nextMapProviderId });
    },
    changeHideOfficialPosts: async (hide: boolean) => {
      setHideOfficialPosts(hide);
      await save({ hideOfficialPosts: hide });
    },
  };
}

export type MapPreferences = ReturnType<typeof useMapPreferences>;

export const trackedPreferenceActions = (preferences: MapPreferences, track: TrackEvent) => ({
  updateMapProvider: async (providerId: MapProviderId) => {
    await preferences.changeMapProvider(providerId);
    track("settings_map_provider_changed", { provider: providerId });
  },
  updateLanguage: async (nextLanguage: AppLanguage) => {
    await preferences.changeLanguage(nextLanguage);
    track("settings_language_changed", { language: nextLanguage });
  },
  updateThemeMode: async (nextThemeMode: AppThemeMode) => {
    await preferences.changeThemeMode(nextThemeMode);
    track("settings_theme_changed", { theme_mode: nextThemeMode });
  },
  updateHideOfficialPosts: async (hide: boolean) => {
    await preferences.changeHideOfficialPosts(hide);
    track("settings_official_posts_changed", { hidden: hide });
  },
});
