import type { AppLanguage } from "../app/types";

export const SHELL_COPY: Record<AppLanguage, Record<
  | "navigation"
  | "account"
  | "yourProfile"
  | "home"
  | "saved"
  | "followedPeople"
  | "newPost"
  | "all"
  | "allFollowed"
  | "categories"
  | "feedSwitcher"
  | "search"
  | "showMap"
  | "showList"
  | "resizePanel"
  | "expandPanel"
  | "collapsePanel"
  | "loading"
  | "feedAreaTitle"
  | "feedAreaEmpty"
  | "feedbackShort"
  | "feedEndNote"
  | "feedEndLink",
  string
>> = {
  pl: {
    navigation: "Nawigacja",
    account: "Konto",
    yourProfile: "Twój profil",
    home: "Start: mapa i wpisy z okolicy",
    saved: "Zapisane",
    followedPeople: "Obserwowani",
    newPost: "nowy wpis",
    all: "Wszyscy",
    allFollowed: "Wszyscy obserwowani",
    categories: "Kategorie wpisów",
    feedSwitcher: "Które wpisy pokazać",
    search: "Szukaj",
    showMap: "Mapa",
    showList: "Pokaż listę wpisów",
    resizePanel: "Zmień szerokość panelu",
    expandPanel: "Poszerz panel",
    collapsePanel: "Zwęź panel",
    loading: "Ładowanie",
    feedAreaTitle: "Ten obszar",
    feedAreaEmpty: "Brak wpisów w tym obszarze.",
    feedbackShort: "Opinia",
    feedEndNote: "Coś nie działa albo czegoś brakuje?",
    feedEndLink: "Napisz.",
  },
  en: {
    navigation: "Navigation",
    account: "Account",
    yourProfile: "Your profile",
    home: "Home: map and nearby posts",
    saved: "Saved",
    followedPeople: "Following",
    newPost: "new post",
    all: "All",
    allFollowed: "All people you follow",
    categories: "Post categories",
    feedSwitcher: "Which posts to show",
    search: "Search",
    showMap: "Map",
    showList: "Show the list of posts",
    resizePanel: "Resize panel",
    expandPanel: "Widen panel",
    collapsePanel: "Narrow panel",
    loading: "Loading",
    feedAreaTitle: "This area",
    feedAreaEmpty: "No posts in this area.",
    feedbackShort: "Feedback",
    feedEndNote: "Something broken or missing?",
    feedEndLink: "Tell us.",
  },
};
