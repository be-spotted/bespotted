import type { AppLanguage } from "../app/types";

export const DONATE_URL = "https://buycoffee.to/grajpap";

export const DONATE_COPY: Record<AppLanguage, Record<"title" | "hint", string>> = {
  pl: {
    title: "Postaw kawę",
    hint: "Wszystko idzie na rozwój Bespotted, np. licencję na iOS.",
  },
  en: {
    title: "Buy me a coffee",
    hint: "Everything goes back into Bespotted, e.g. the iOS license.",
  },
};
