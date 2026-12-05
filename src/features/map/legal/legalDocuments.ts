import type { AppLanguage } from "../../../app/types";
import type { LegalDocument } from "../../../i18n/legalCopy";

const HREF: Record<LegalDocument, string> = {
  terms: "https://be-spotted.org/terms/",
  privacy: "https://be-spotted.org/privacy/",
  childSafety: "https://be-spotted.org/child-safety/",
  report: "https://be-spotted.org/report/",
};

// Each page is Polish first, with the English version under this anchor.
const ENGLISH_SECTION = "#english";

export const legalDocumentUrl = (document: LegalDocument, language: AppLanguage) =>
  `${HREF[document]}${language === "en" ? ENGLISH_SECTION : ""}`;
