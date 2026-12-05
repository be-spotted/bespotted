import type { AppLanguage } from "../app/types";

export const SETTINGS_COPY = {
  pl: {
    about: "Bespotted",
    more: "Więcej",
    close: "Zamknij",
    less: "Mniej",
    exportHint: "Plik JSON ze wszystkim, co o Tobie zapisujemy.",
    deleteTitle: "Usunąć konto?",
    deleteTypeHint: (handle: string) => `Wpisz ${handle}, żeby potwierdzić.`,
    deleteTypeLabel: "Twoja nazwa użytkownika",
    deleteConfirm: "Usuń konto",
  },
  en: {
    about: "Bespotted",
    more: "More",
    close: "Close",
    less: "Less",
    exportHint: "A JSON file with everything we keep about you.",
    deleteTitle: "Delete your account?",
    deleteTypeHint: (handle: string) => `Type ${handle} to confirm.`,
    deleteTypeLabel: "Your username",
    deleteConfirm: "Delete account",
  },
} satisfies Record<AppLanguage, Record<string, string | ((handle: string) => string)>>;
