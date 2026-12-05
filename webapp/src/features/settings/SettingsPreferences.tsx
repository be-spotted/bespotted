import { mdiUnfoldMoreHorizontal } from "@mdi/js";

import type { AppLanguage, AppThemeMode } from "@shared/app/types";

import { MAP_PROVIDERS } from "../../lib/config";
import { MdiIcon } from "../../ui/MdiIcon";
import { Menu, useMenu, type MenuItem } from "../../ui/Menu";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { SettingsGroup, SettingsRow } from "./SettingsRows";

const LANGUAGES: Record<AppLanguage, string> = { pl: "Polski", en: "English" };

const THEME_KEYS: Record<AppThemeMode, "system" | "light" | "dark" | "oledShort"> = {
  system: "system",
  light: "light",
  dark: "dark",
  oled: "oledShort",
};

// The value sits at the row's right end and opens a small menu with a check
// on the current one, so the row's right edge stays even.
function LanguageRow({ ctx }: { ctx: MapCtx }) {
  const menu = useMenu<HTMLButtonElement>();
  const items: MenuItem[] = (Object.keys(LANGUAGES) as AppLanguage[]).map((id) => ({
    key: id,
    label: LANGUAGES[id],
    checked: ctx.language === id,
    run: () => void ctx.updateLanguage(id),
  }));
  return (
    <SettingsRow
      title={ctx.t.language}
      control={
        <>
          <button
            ref={menu.anchorRef}
            type="button"
            className="settings-value"
            aria-haspopup="menu"
            aria-expanded={menu.open}
            aria-label={`${ctx.t.language}: ${LANGUAGES[ctx.language]}`}
            onClick={menu.toggle}
          >
            {LANGUAGES[ctx.language]}
            <MdiIcon path={mdiUnfoldMoreHorizontal} size={18} />
          </button>
          {menu.open ? <Menu anchor={menu.anchorRef} label={ctx.t.language} items={items} onClose={menu.close} /> : null}
        </>
      }
    />
  );
}

// A setting that shows itself: each choice is a small picture of what it
// gives, and the row's second line names the current one.
function Swatches<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ id: T; label: string; look: string }>;
  onChange: (id: T) => void;
}) {
  // Arrow keys move through the choices, as in any radio group.
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = options.findIndex((option) => option.id === value);
    const next = options[(at + step + options.length) % options.length];
    onChange(next.id);
    event.currentTarget.querySelectorAll<HTMLElement>("[role='radio']")[options.indexOf(next)]?.focus();
  };
  return (
    <div className="settings-swatches" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          tabIndex={value === option.id ? 0 : -1}
          aria-label={option.label}
          title={option.label}
          className={`settings-swatch ${option.look}`}
          onClick={() => onChange(option.id)}
        />
      ))}
    </div>
  );
}

export function SettingsPreferences({ ctx }: { ctx: MapCtx }) {
  const { t, themeMode } = ctx;
  const darkMap = MAP_PROVIDERS.find((provider) => provider.dark);
  const lightMap = MAP_PROVIDERS.find((provider) => !provider.dark);
  return (
    <SettingsGroup title={t.preferences}>
      <LanguageRow ctx={ctx} />
      <SettingsRow
        title={t.theme}
        description={t[THEME_KEYS[themeMode]]}
        control={
          <Swatches<AppThemeMode>
            label={t.theme}
            value={themeMode}
            options={(Object.keys(THEME_KEYS) as AppThemeMode[]).map((id) => ({
              id,
              label: t[THEME_KEYS[id]],
              look: `theme-${id}`,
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
            <Swatches
              label={t.map}
              value={ctx.selectedMapProvider.id}
              options={[
                { id: lightMap.id, label: t.mapStyleLightShort, look: "map-thumb map-light" },
                { id: darkMap.id, label: t.mapStyleDarkShort, look: "map-thumb map-dark" },
              ]}
              onChange={(id) => void ctx.updateMapProvider(id)}
            />
          }
        />
      ) : null}
    </SettingsGroup>
  );
}
