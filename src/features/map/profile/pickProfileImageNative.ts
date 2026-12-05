import * as ImagePicker from "expo-image-picker";

import type { AppLanguage, PickedImageAsset } from "../../../app/types";
import { PROFILE_PHOTO_COPY } from "../../../i18n/profilePhotoCopy";
import { validatePickedMediaAsset } from "../../../lib/media";
import { Alert } from "../../../ui/overlays/alertQueue";
import {
  PROFILE_IMAGE_ASPECT,
  PROFILE_IMAGE_QUALITY,
  profileImageProblem,
  profileImageSourceButtons,
  type ProfileImageKind,
  type ProfileImageSource,
} from "./profileImageSource";

const askSource = (kind: ProfileImageKind, language: AppLanguage) =>
  new Promise<ProfileImageSource | null>((resolve) => {
    const { title, buttons } = profileImageSourceButtons(kind, language, resolve);
    Alert.alert(title, undefined, buttons);
  });

// A profile picture from the gallery or the camera, cropped on the picker's
// own crop screen to the profile's aspect. Problems are told with `notify`;
// null is a cancel or a refusal.
export function profileImagePicker({ language, notify }: { language: AppLanguage; notify: (message: string) => void }) {
  return async (kind: ProfileImageKind): Promise<PickedImageAsset | null> => {
    const source = await askSource(kind, language);
    if (!source) return null;
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ["images"],
      quality: PROFILE_IMAGE_QUALITY[kind],
      allowsEditing: true,
      aspect: PROFILE_IMAGE_ASPECT[kind],
    };
    if (source === "camera") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        notify(PROFILE_PHOTO_COPY[language].cameraDenied);
        return null;
      }
    }
    const result = source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (!asset?.uri) return null;
    const problem = validatePickedMediaAsset(asset);
    if (problem) {
      notify(profileImageProblem(problem, language));
      return null;
    }
    return asset;
  };
}
