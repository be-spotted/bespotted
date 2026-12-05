import type { AppLanguage } from "../app/types";

const WEB_PUSH_COPY = {
  pl: {
    blocked: "Powiadomienia są zablokowane w ustawieniach przeglądarki. Odblokuj je tam dla tej strony.",
    installFirst:
      "Na iPhonie lub iPadzie powiadomienia działają po dodaniu Bespotted do ekranu początkowego: w Safari stuknij Udostępnij, potem Dodaj do ekranu początkowego (jeśli tego nie widać, stuknij Więcej).",
  },
  en: {
    blocked: "Notifications are blocked in your browser settings. Allow them there for this site.",
    installFirst:
      "On iPhone or iPad, notifications work after you add Bespotted to the Home Screen: in Safari tap Share, then Add to Home Screen (if you do not see it, tap More).",
  },
} as const;

export const webPushCopy = (language: AppLanguage) => WEB_PUSH_COPY[language];
