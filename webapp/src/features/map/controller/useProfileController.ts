import { useEffect, useRef, useState } from "react";

import { useProfileActions } from "@shared/features/map/profile/useProfileActions";
import { normalizeSpotList } from "@shared/features/spots/storage";
import { CROP_COPY } from "@shared/i18n/cropCopy";

import { registerPickedFile, releasePickedFile } from "../../../lib/media";
import { pickProfileImage } from "../../../lib/mediaPicker";
import type { ProfileCropRequest, ProfileCropResult } from "../../profile/ImageCropDialog";
import type { SearchCtx } from "./useSearchController";

export function useProfileController(c: SearchCtx) {
  const { demo, language, profileEditorOpen, setSnack, t } = c;
  // A signed-in pick is uploaded and then unused; demo keeps showing it.
  const lastPickRef = useRef<string | null>(null);
  const [profileCropRequest, setProfileCropRequest] = useState<ProfileCropRequest | null>(null);
  // A guest reads profiles through the public routes. A backend without them
  // answers 401 or 404, and the guest gets a plain empty state instead.
  const [guestProfilesMissing, setGuestProfilesMissing] = useState(false);

  // The browser file picker has no crop step, so the web shows its own dialog.
  const cropPicked = (kind: "avatar" | "cover", src: string) =>
    new Promise<ProfileCropResult>((resolve) => {
      let settled = false;
      setProfileCropRequest({
        kind,
        src,
        finish: (result) => {
          if (settled) return;
          settled = true;
          setProfileCropRequest(null);
          resolve(result);
        },
      });
    });

  // The browser back button can close the editor under an open crop dialog.
  useEffect(() => {
    if (!profileEditorOpen) profileCropRequest?.finish(null);
  }, [profileCropRequest, profileEditorOpen]);

  const actions = useProfileActions({
    ...c,
    guestProfiles: !guestProfilesMissing,
    onGuestProfilesMissing: () => setGuestProfilesMissing(true),
    normalizeSpotList,
    pickProfileImageAsset: async (kind) => {
      if (!demo) releasePickedFile(lastPickRef.current);
      lastPickRef.current = null;
      const result = await pickProfileImage();
      if (result.error) {
        releasePickedFile(result.asset?.uri);
        setSnack(result.error === "image_too_large" ? t.imageTooLarge : t.mediaUnsupported);
        return null;
      }
      if (!result.asset) return null;
      const cropped = await cropPicked(kind, result.asset.uri);
      releasePickedFile(result.asset.uri);
      if (cropped === "failed") setSnack(CROP_COPY[language].failed);
      if (!cropped || cropped === "failed") return null;
      const fileName = `${kind}.jpg`;
      const uri = registerPickedFile(new File([cropped], fileName, { type: "image/jpeg" }));
      lastPickRef.current = uri;
      return { uri, fileName, mimeType: "image/jpeg" };
    },
  });
  return { ...actions, guestProfilesMissing, profileCropRequest };
}

export type ProfileCtx = SearchCtx & ReturnType<typeof useProfileController>;
