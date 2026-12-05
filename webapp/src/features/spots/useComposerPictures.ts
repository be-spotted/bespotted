import {
  useComposerPictures as useSharedComposerPictures,
  type ComposerPicturesInput,
  type PicturePlatform,
} from "@shared/features/spots/useComposerPictures";

import { releasePickedFile } from "../../lib/media";
import { pickSpotPictures } from "../../lib/mediaPicker";
import { loadSpotPictureLimit } from "../../lib/pictureLimit";

export type { ComposerPictures } from "@shared/features/spots/useComposerPictures";

const BROWSER_PICTURES: PicturePlatform = {
  loadLimit: loadSpotPictureLimit,
  pick: pickSpotPictures,
  release: releasePickedFile,
};

// The browser picks files with its file input and frees their object URLs.
export function useComposerPictures(input: Omit<ComposerPicturesInput, "platform">) {
  return useSharedComposerPictures({ ...input, platform: BROWSER_PICTURES });
}
