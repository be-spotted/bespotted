import type { AppLanguage } from "../app/types";

export const MENTION_COPY: Record<AppLanguage, Record<"list" | "mentioned" | "anonymous", string>> = {
  pl: {
    list: "Osoby do oznaczenia",
    mentioned: "Wspomina o Tobie",
    anonymous: "Ktoś wspomina o Tobie w anonimowym wpisie",
  },
  en: {
    list: "People to mention",
    mentioned: "Mentioned you",
    anonymous: "Someone mentioned you in an anonymous post",
  },
};
