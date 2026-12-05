import type { AppLanguage } from "../../../app/types";
import { COPY } from "../../../i18n/copy";
import { COMPOSER_PICTURE_COPY } from "../../../i18n/composerPictureCopy";
import type { MediaValidationError } from "../../../lib/mediaValidation";
import type { AlertButton } from "../../../ui/overlays/alertQueue";

export type ProfileImageKind = "avatar" | "cover";
export type ProfileImageSource = "library" | "camera";

// The cover is shown at 3:1 on the profile (cropMath CROP_ASPECT); the system
// crop screen of the picker frames both.
export const PROFILE_IMAGE_ASPECT: Record<ProfileImageKind, [number, number]> = { avatar: [1, 1], cover: [3, 1] };
export const PROFILE_IMAGE_QUALITY: Record<ProfileImageKind, number> = { avatar: 0.78, cover: 0.82 };

// The choice before the picker: the gallery or the camera, as the composer
// offers them, under the button's own title, with Cancel.
export function profileImageSourceButtons(
  kind: ProfileImageKind,
  language: AppLanguage,
  pick: (source: ProfileImageSource | null) => void,
): { title: string; buttons: AlertButton[] } {
  const t = COPY[language];
  const pictures = COMPOSER_PICTURE_COPY[language];
  return {
    title: kind === "avatar" ? t.changeAvatar : t.changeCover,
    buttons: [
      { text: pictures.addPicture, onPress: () => pick("library") },
      { text: pictures.takePhoto, onPress: () => pick("camera") },
      { text: t.cancel, style: "cancel", onPress: () => pick(null) },
    ],
  };
}

// The web's messages for a file the picker returned but the upload refuses.
export const profileImageProblem = (error: MediaValidationError, language: AppLanguage) =>
  error === "image_too_large" ? COPY[language].imageTooLarge : COPY[language].mediaUnsupported;
