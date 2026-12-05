import type { AppLanguage, AppThemeMode, MapProviderId } from "../../../app/types";
import { mapProviderIdForTheme } from "../mapTheme";

export type StoredSettings = {
  mapProviderId?: MapProviderId;
  language?: AppLanguage;
  themeMode?: AppThemeMode;
  hideOfficialPosts?: boolean;
};

const isThemeMode = (value: unknown): value is AppThemeMode =>
  value === "system" || value === "light" || value === "dark" || value === "oled";

export function resolveStoredSettings(
  value: string | null,
  knownProviderIds: readonly MapProviderId[],
  dark: boolean,
): StoredSettings {
  if (!value) return {};
  const parsed = JSON.parse(value) as StoredSettings;
  const resolved: StoredSettings = {};
  if (parsed.mapProviderId && knownProviderIds.includes(parsed.mapProviderId)) {
    resolved.mapProviderId = parsed.mapProviderId;
  }
  if (parsed.language === "pl" || parsed.language === "en") {
    resolved.language = parsed.language;
  }
  if (isThemeMode(parsed.themeMode)) {
    resolved.themeMode = parsed.themeMode;
    resolved.mapProviderId = mapProviderIdForTheme(parsed.themeMode, dark);
  }
  // Team posts show by default. The `showOfficialPosts` value written while
  // team posts defaulted to hidden is not read: every settings save wrote it,
  // so it does not tell a choice from that default.
  if (typeof parsed.hideOfficialPosts === "boolean") {
    resolved.hideOfficialPosts = parsed.hideOfficialPosts;
  }
  return resolved;
}
