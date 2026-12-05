import type { AppLanguage } from "../app/types";

export const HUBS_COPY = {
  pl: {
    hubs: "Kategorie",
    hubNearby: "Okolica",
    hubNearbySubtitle: "Wpisy z najbliższej okolicy",
    hubMeetups: "Wydarzenia",
    meetupLabel: "Wydarzenie",
    hubMeetupsSubtitle: "Zaproszenia, plany i wspólne wyjścia",
    hubForumSubtitle: "Lokalne forum",
    hubEmpty: "Brak wpisów w tym miejscu.",
    people: "osób",
    peopleOne: "osoba",
    peopleFew: "osoby",
    discussions: "rozmów",
  },
  en: {
    hubs: "Categories",
    hubNearby: "Nearby",
    hubNearbySubtitle: "Posts from your immediate area",
    hubMeetups: "Events",
    meetupLabel: "Event",
    hubMeetupsSubtitle: "Invites, plans, and low-pressure gatherings",
    hubForumSubtitle: "Local forum",
    hubEmpty: "No posts in this place.",
    people: "people",
    peopleOne: "person",
    peopleFew: "people",
    discussions: "discussions",
  },
} satisfies Record<AppLanguage, Record<string, string>>;
