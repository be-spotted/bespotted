import type { AppLanguage } from "../app/types";

export type LegalDocument = "terms" | "privacy" | "childSafety" | "report";

export const LEGAL_LINK_LABEL: Record<AppLanguage, Record<LegalDocument, string>> = {
  pl: { terms: "Regulamin", privacy: "Prywatność", childSafety: "Bezpieczeństwo dzieci", report: "Zgłoś bez konta" },
  en: { terms: "Terms", privacy: "Privacy Policy", childSafety: "Child Safety", report: "Report without an account" },
};

export const AGE_LINE: Record<AppLanguage, string> = {
  pl: "Dla osób od 16 lat.",
  en: "For people aged 16 and over.",
};

export const AGE_CONFIRM = { pl: "Mam ukończone 16 lat", en: "I am 16 or older" } as const;
