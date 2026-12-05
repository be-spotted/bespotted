import type { AppLanguage } from "../app/types";

export const ANALYTICS_CONSENT_COPY = {
  pl: {
    title: "Zezwolić na analitykę?",
    text: "Statystyki techniczne z losowym identyfikatorem, bez treści wpisów i lokalizacji. Zgodę zmienisz w ustawieniach.",
    terms: "Korzystając z Bespotted, akceptujesz Regulamin i Politykę Prywatności.",
    allow: "Zezwól na analitykę",
    refuse: "Bez analityki",
  },
  en: {
    title: "Allow analytics?",
    text: "Technical statistics with a random identifier, never post content or location. You can change this in Settings.",
    terms: "By using Bespotted you accept the Terms and Privacy Policy.",
    allow: "Allow analytics",
    refuse: "Without analytics",
  },
} satisfies Record<AppLanguage, Record<string, string>>;
