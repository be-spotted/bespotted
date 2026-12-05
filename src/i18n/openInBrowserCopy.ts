import type { AppLanguage } from "../app/types";

export const OPEN_IN_BROWSER_COPY: Record<AppLanguage, Record<"explain" | "open" | "openSafari" | "copy" | "copied" | "copyFailed", string>> = {
  pl: {
    explain: "Google nie pozwala logować się w przeglądarce wbudowanej w aplikację.",
    open: "Otwórz w przeglądarce",
    openSafari: "Otwórz w Safari",
    copy: "Skopiuj link",
    copied: "Skopiowano. Wklej link w przeglądarce.",
    copyFailed: "Nie udało się skopiować. Otwórz stronę w przeglądarce z menu ⋯.",
  },
  en: {
    explain: "Google does not allow sign-in inside an app's built-in browser.",
    open: "Open in browser",
    openSafari: "Open in Safari",
    copy: "Copy link",
    copied: "Copied. Paste the link into your browser.",
    copyFailed: "Could not copy. Open this page in your browser from the ⋯ menu.",
  },
};
