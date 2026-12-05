import type { AppLanguage } from "../app/types";

// `cameraDenied` is the app's: the web picks a file and has no camera step.
export const PROFILE_PHOTO_COPY: Record<AppLanguage, Record<"cover" | "avatar" | "cameraDenied", string>> = {
  pl: { cover: "Pokaż zdjęcie w tle", avatar: "Pokaż zdjęcie profilowe", cameraDenied: "Włącz dostęp do aparatu, aby zrobić zdjęcie." },
  en: { cover: "View cover photo", avatar: "View profile photo", cameraDenied: "Allow camera access to take a photo." },
};
