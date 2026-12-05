import type { AppLanguage } from "../app/types";

// What Saved and the Following feed say when they are empty: one line, and
// for Saved the one thing that is not obvious (the event reminder).
export const LIST_EMPTY_COPY: Record<
  AppLanguage,
  { savedEmpty: string; savedReminder: string; showNearby: string }
> = {
  pl: {
    savedEmpty: "Nic jeszcze nie zapisano.",
    savedReminder: "O zapisanym wydarzeniu przypomnimy godzinę przed startem.",
    showNearby: "Pokaż okolicę",
  },
  en: {
    savedEmpty: "Nothing saved yet.",
    savedReminder: "A saved event gets a reminder an hour before it starts.",
    showNearby: "Show Nearby",
  },
};
