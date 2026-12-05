import type { AppLanguage } from "../../../app/types";

export const OFFICIAL_POSTS_COPY = {
  pl: {
    sectionTitle: "Wpisy",
    title: "Ukryj wpisy @bespotted_team",
    description: "Lista wpisów i mapa nie pokażą wydarzeń ani miejsc dodanych przez zespół Bespotted.",
  },
  en: {
    sectionTitle: "Feed",
    title: "Hide @bespotted_team posts",
    description: "The feed and map skip events and places added by the Bespotted team.",
  },
} satisfies Record<AppLanguage, Record<string, string>>;
