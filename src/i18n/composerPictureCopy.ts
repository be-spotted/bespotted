import type { AppLanguage } from "../app/types";

export const COMPOSER_PICTURE_COPY: Record<
  AppLanguage,
  {
    tooMany: (max: number) => string;
    videoAlone: string;
    picture: (position: number, count: number) => string;
    moveEarlier: string;
    moveLater: string;
    remove: string;
    addPicture: string;
    checking: string;
    preparing: string;
    refused: string;
    retry: string;
    takePhoto: string;
  }
> = {
  pl: {
    tooMany: (max) => `Do wpisu dodasz najwyżej ${max} ${max < 5 ? "zdjęcia" : "zdjęć"}.`,
    videoAlone: "Film dodaj sam, bez zdjęć.",
    picture: (position, count) => `Zdjęcie ${position} z ${count}`,
    moveEarlier: "Przesuń wcześniej",
    moveLater: "Przesuń dalej",
    remove: "Usuń zdjęcie",
    addPicture: "Dodaj zdjęcie",
    checking: "Sprawdzamy",
    preparing: "Przygotowujemy…",
    refused: "Odrzucone",
    retry: "Wyślij ponownie",
    takePhoto: "Zrób zdjęcie",
  },
  en: {
    tooMany: (max) => `A post takes at most ${max} photos.`,
    videoAlone: "Add a video on its own, without photos.",
    picture: (position, count) => `Photo ${position} of ${count}`,
    moveEarlier: "Move earlier",
    moveLater: "Move later",
    remove: "Remove photo",
    addPicture: "Add photo",
    checking: "Checking",
    preparing: "Preparing…",
    refused: "Refused",
    retry: "Send again",
    takePhoto: "Take photo",
  },
};
