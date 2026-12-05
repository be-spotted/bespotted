import type { AppLanguage } from "../app/types";

export const CROP_COPY: Record<
  AppLanguage,
  Record<
    "avatarTitle" | "coverTitle" | "hint" | "zoom" | "frame" | "cancel" | "save" | "failed",
    string
  >
> = {
  pl: {
    avatarTitle: "Przytnij zdjęcie profilowe",
    coverTitle: "Przytnij tło profilu",
    hint: "Przeciągnij, aby przesunąć. Przybliż kółkiem myszy, suwakiem lub dwoma palcami.",
    zoom: "Przybliżenie",
    frame: "Kadr zdjęcia. Strzałki przesuwają zdjęcie.",
    cancel: "Anuluj",
    save: "Zapisz",
    failed: "Nie udało się przyciąć zdjęcia. Wybierz inne.",
  },
  en: {
    avatarTitle: "Crop profile photo",
    coverTitle: "Crop profile cover",
    hint: "Drag to move. Zoom with the mouse wheel, the slider or two fingers.",
    zoom: "Zoom",
    frame: "Photo crop. Arrow keys move the photo.",
    cancel: "Cancel",
    save: "Save",
    failed: "Could not crop this photo. Choose another one.",
  },
};
