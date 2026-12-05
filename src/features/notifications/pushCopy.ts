import type { AppLanguage } from "../../app/types";

const PUSH_COPY = {
  pl: {
    channelName: "Wpisy obserwowanych osób",
    settingTitle: "Powiadomienia push",
    settingDescription:
      "Powiadomimy Cię, gdy ktoś, kogo obserwujesz, doda wpis. Na ekranie blokady nie pokazujemy treści wpisu.",
    blocked:
      "Powiadomienia są wyłączone w ustawieniach telefonu. Włącz je tam dla Bespotted.",
    openSystemSettings: "Otwórz ustawienia",
    unavailable: "Powiadomienia są teraz niedostępne. Spróbuj ponownie później.",
    failed: "Nie udało się zapisać ustawienia. Spróbuj ponownie.",
    promptTitle: "Powiadomienia o nowych wpisach?",
    promptBody:
      "Powiadomimy Cię, gdy ktoś, kogo obserwujesz, doda wpis. Możesz to zmienić w ustawieniach.",
    promptAccept: "Włącz",
    promptDecline: "Nie teraz",
  },
  en: {
    channelName: "Posts from people you follow",
    settingTitle: "Push notifications",
    settingDescription:
      "Get a notice when someone you follow adds a post. The post text is not shown on the lock screen.",
    blocked: "Notifications are off in your phone settings. Turn them on there for Bespotted.",
    openSystemSettings: "Open settings",
    unavailable: "Notifications are not available right now. Try again later.",
    failed: "Could not save the setting. Try again.",
    promptTitle: "Get notified about new posts?",
    promptBody:
      "We will let you know when someone you follow adds a post. You can change this in settings.",
    promptAccept: "Turn on",
    promptDecline: "Not now",
  },
} as const;

export type PushCopy = (typeof PUSH_COPY)[AppLanguage];

export const pushCopy = (language: AppLanguage): PushCopy => PUSH_COPY[language];
