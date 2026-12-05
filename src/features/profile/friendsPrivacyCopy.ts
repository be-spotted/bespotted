import type { AppLanguage } from "../../app/types";

export type PeopleListNote = "private" | "mutual" | "ownPrivate";

export const FRIENDS_PRIVACY_COPY: Record<
  AppLanguage,
  {
    settingTitle: string;
    settingHelp: string;
    saveFailed: string;
    loadFailed: string;
    retry: string;
    notes: Record<PeopleListNote, string>;
  }
> = {
  pl: {
    settingTitle: "Publiczna lista znajomych",
    settingHelp:
      "Po wyłączeniu inni nie widzą Twoich znajomych ani obserwowanych. Twoi znajomi widzą tylko wspólnych znajomych.",
    saveFailed: "Nie udało się zapisać. Spróbuj ponownie.",
    loadFailed: "Nie udało się wczytać ustawienia.",
    retry: "Spróbuj ponownie",
    notes: {
      private: "Ta osoba ukrywa swoją listę znajomych.",
      mutual: "Widzisz tylko wspólnych znajomych.",
      ownPrivate: "Twoja lista jest prywatna. Znajomi widzą tylko wspólnych znajomych.",
    },
  },
  en: {
    settingTitle: "Public friends list",
    settingHelp:
      "When off, others cannot see your friends or who you follow. Your friends see only mutual friends.",
    saveFailed: "Could not save. Try again.",
    loadFailed: "Could not load this setting.",
    retry: "Try again",
    notes: {
      private: "This person keeps their friends list private.",
      mutual: "You see mutual friends only.",
      ownPrivate: "Your list is private. Friends see only mutual friends.",
    },
  },
};
