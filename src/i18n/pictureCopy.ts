import type { AppLanguage } from "../app/types";

export const PICTURE_COPY: Record<
  AppLanguage,
  {
    pictures: string;
    previous: string;
    next: string;
    position: (position: number, count: number) => string;
    count: (count: number) => string;
    postImage: string;
    postVideo: string;
  }
> = {
  pl: {
    pictures: "Zdjęcia do wpisu",
    previous: "Poprzednie zdjęcie",
    next: "Następne zdjęcie",
    position: (position, count) => `Zdjęcie ${position} z ${count}`,
    count: (count) => `${count} ${count < 5 ? "zdjęcia" : "zdjęć"}`,
    postImage: "Zdjęcie do wpisu",
    postVideo: "Film do wpisu",
  },
  en: {
    pictures: "Post photos",
    previous: "Previous photo",
    next: "Next photo",
    position: (position, count) => `Photo ${position} of ${count}`,
    count: (count) => `${count} photos`,
    postImage: "Post image",
    postVideo: "Post video",
  },
};
