import type { AppLanguage } from "../app/types";

export const languageForLocale = (languageCode: string | null | undefined): AppLanguage =>
  languageCode?.toLowerCase() === "pl" ? "pl" : "en";
