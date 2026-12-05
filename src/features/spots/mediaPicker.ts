import * as ImagePicker from "expo-image-picker";

import type { PickedMediaAsset } from "../../app/types";
import { API_URL } from "../../lib/config";
import { spotPictureLimitLoader } from "../../lib/pictureLimit";
import { MAX_VIDEO_DURATION_MS, validatePickedMediaAsset } from "../../lib/media";
import type { PicturePlatform, PicturePickerError, PicturesPickerResult } from "./useComposerPictures";

export type MediaPickerError = PicturePickerError;

const QUALITY = 0.82;

// Each picked file is checked; the first problem is reported and the files
// that have one are left out, as on the web.
const checked = (result: ImagePicker.ImagePickerResult): PicturesPickerResult => {
  if (result.canceled) return { assets: [], error: null };
  const assets: PickedMediaAsset[] = [];
  let error: PicturePickerError | null = null;
  for (const asset of result.assets) {
    const problem = validatePickedMediaAsset(asset);
    if (problem) error ??= problem;
    else assets.push(asset);
  }
  return { assets, error };
};

// Several pictures, or one video, for a post that takes up to `room` more
// files. Android's photo picker needs no permission; the camera does.
export const pickSpotPictures: PicturePlatform["pick"] = async (room, { camera = false, picturesOnly = false }) => {
  if (camera) {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { assets: [], error: "permission_denied" };
    return checked(await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: QUALITY }));
  }
  const several = room > 1;
  return checked(
    await ImagePicker.launchImageLibraryAsync({
      allowsMultipleSelection: several,
      selectionLimit: several ? room : 1,
      orderedSelection: true,
      mediaTypes: picturesOnly ? ["images"] : ["images", "videos"],
      quality: QUALITY,
      videoMaxDuration: MAX_VIDEO_DURATION_MS / 1000,
    }),
  );
};

// A picked file lives in the app's cache until the system clears it, so
// nothing has to be freed by hand.
export const releasePickedFile: PicturePlatform["release"] = () => undefined;

export const APP_PICTURES: PicturePlatform = {
  loadLimit: spotPictureLimitLoader(API_URL),
  pick: pickSpotPictures,
  release: releasePickedFile,
};
