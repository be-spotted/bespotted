import type { AppLanguage } from "../app/types";

export const APPEARANCE_COPY = {
  pl: {
    system: "System",
    light: "Jasny",
    dark: "Ciemny",
    oled: "Czarny / OLED",
    oledShort: "Czarny",
    mapStyleLightShort: "Jasna",
    mapStyleDarkShort: "Ciemna",
  },
  en: {
    system: "System",
    light: "Light",
    dark: "Dark",
    oled: "Black / OLED",
    oledShort: "Black",
    mapStyleLightShort: "Light",
    mapStyleDarkShort: "Dark",
  },
} satisfies Record<AppLanguage, Record<string, string>>;
