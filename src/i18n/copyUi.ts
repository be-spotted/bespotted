import type { AppLanguage } from "../app/types";

// Labels the shared native primitives (src/ui) say themselves.
export const UI_COPY = {
  pl: {
    uiBack: "Wstecz",
    uiClose: "Zamknij",
    uiOk: "OK",
  },
  en: {
    uiBack: "Back",
    uiClose: "Close",
    uiOk: "OK",
  },
} satisfies Record<AppLanguage, Record<string, string>>;
