import React from "react";

import type { AppLanguage, AppThemeMode, MapProviderId } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { MAP_PROVIDERS } from "../../../lib/config";
import { SettingsGroup, SettingsRow } from "../settings/SettingsRows";
import { SettingsSwatches } from "../settings/SettingsSwatches";
import { SettingsValueMenu } from "../settings/SettingsValueMenu";
import { MAP_SWATCHES, THEME_SWATCHES } from "../settings/swatchLooks";

export type SettingsPreferencesContext = {
  language: AppLanguage;
  selectedMapProvider: { id: MapProviderId; dark: boolean };
  t: (typeof COPY)[AppLanguage];
  themeMode: AppThemeMode;
  updateLanguage: (language: AppLanguage) => void | Promise<void>;
  updateMapProvider: (providerId: MapProviderId) => void | Promise<void>;
  updateThemeMode: (mode: AppThemeMode) => void | Promise<void>;
};

const THEME_KEYS: Record<AppThemeMode, "system" | "light" | "dark" | "oledShort"> = {
  system: "system",
  light: "light",
  dark: "dark",
  oled: "oledShort",
};

const LANGUAGES: Record<AppLanguage, string> = { pl: "Polski", en: "English" };

// webapp/src/features/settings/SettingsPreferences.tsx: what people change
// often, each one row with its control at the right end, so the right edge
// stays even and nothing in the row is filled with the accent. A change
// applies at once, with no restart.
export function SettingsPreferences({ ctx }: { ctx: SettingsPreferencesContext }) {
  const { t, language, themeMode } = ctx;
  const darkMap = MAP_PROVIDERS.find((provider) => provider.dark);
  const lightMap = MAP_PROVIDERS.find((provider) => !provider.dark);
  return (
    <SettingsGroup title={t.preferences}>
      <SettingsRow
        title={t.language}
        control={
          <SettingsValueMenu<AppLanguage>
            label={t.language}
            value={language}
            options={(Object.keys(LANGUAGES) as AppLanguage[]).map((id) => ({ id, label: LANGUAGES[id] }))}
            onChange={(id) => void ctx.updateLanguage(id)}
          />
        }
      />
      <SettingsRow
        title={t.theme}
        description={t[THEME_KEYS[themeMode]]}
        control={
          <SettingsSwatches<AppThemeMode>
            label={t.theme}
            value={themeMode}
            options={(Object.keys(THEME_KEYS) as AppThemeMode[]).map((id) => ({
              id,
              label: t[THEME_KEYS[id]],
              look: THEME_SWATCHES[id],
            }))}
            onChange={(id) => void ctx.updateThemeMode(id)}
          />
        }
      />
      {darkMap && lightMap ? (
        <SettingsRow
          title={t.map}
          description={ctx.selectedMapProvider.dark ? t.mapStyleDarkShort : t.mapStyleLightShort}
          control={
            <SettingsSwatches<MapProviderId>
              label={t.map}
              value={ctx.selectedMapProvider.id}
              options={[
                { id: lightMap.id, label: t.mapStyleLightShort, look: MAP_SWATCHES.light, thumb: true },
                { id: darkMap.id, label: t.mapStyleDarkShort, look: MAP_SWATCHES.dark, thumb: true },
              ]}
              onChange={(id) => void ctx.updateMapProvider(id)}
            />
          }
        />
      ) : null}
    </SettingsGroup>
  );
}
