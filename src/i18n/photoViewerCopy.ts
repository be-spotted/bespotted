import type { AppLanguage } from "../app/types";

export const PHOTO_VIEWER_COPY: Record<AppLanguage, Record<"close" | "previous" | "next", string>> = {
  pl: { close: "Zamknij zdjęcie", previous: "Poprzednie zdjęcie", next: "Następne zdjęcie" },
  en: { close: "Close photo", previous: "Previous photo", next: "Next photo" },
};
