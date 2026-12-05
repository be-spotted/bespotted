import { useEffect, useRef, useState } from "react";

import type { AppLanguage, PickedMediaAsset } from "../../app/types";
import { COMPOSER_PICTURE_COPY } from "../../i18n/composerPictureCopy";
import type { MediaValidationError } from "../../lib/mediaValidation";
import {
  composerPictureRow,
  droppedPictureUris,
  isVideoAsset,
  movePicture,
  pictureRoom,
  picturesFull,
  planPictureAdd,
  removePicture,
} from "./composerPictures";
import type { SpotComposerError } from "./useSpotDraft";

type StateSetter<T> = (value: T | ((previous: T) => T)) => void;

export type PicturePickerError = MediaValidationError | "permission_denied";

export type PicturesPickerResult = {
  assets: PickedMediaAsset[];
  error: PicturePickerError | null;
};

/** What each client picks and frees files with: the browser's file input, or the system photo picker. */
export type PicturePlatform = {
  loadLimit: () => Promise<number>;
  pick: (room: number, options: { camera?: boolean; picturesOnly?: boolean }) => Promise<PicturesPickerResult>;
  release: (uri: string) => void;
};

export type ComposerPicturesInput = {
  canInteract: (reason: string) => boolean;
  composer: boolean;
  composerError: SpotComposerError | null;
  demo: boolean;
  extraPictures: PickedMediaAsset[];
  language: AppLanguage;
  mediaAsset: PickedMediaAsset | null;
  mediaErrorMessage: (error: PicturePickerError) => string;
  platform: PicturePlatform;
  saving: boolean;
  setComposerError: (error: SpotComposerError | null) => void;
  setExtraPictures: StateSetter<PickedMediaAsset[]>;
  setMedia: StateSetter<string | null>;
  setMediaAsset: StateSetter<PickedMediaAsset | null>;
  setSnack: (message: string) => void;
};

export function useComposerPictures(c: ComposerPicturesInput) {
  const [limit, setLimit] = useState(1);
  const [progress, setProgress] = useState<number[] | null>(null);
  // The system picker hands its files over only after it has copied and
  // compressed them, and a post must not go out before they are in it.
  const [preparing, setPreparing] = useState(0);
  const copy = COMPOSER_PICTURE_COPY[c.language];
  const { video, pictures } = composerPictureRow(c.mediaAsset, c.extraPictures);

  useEffect(() => {
    if (!c.composer || c.demo) return;
    let active = true;
    void c.platform.loadLimit().then((value) => active && setLimit(value));
    return () => {
      active = false;
    };
  }, [c.composer, c.demo]);

  // A new attempt starts from nothing; a failed one keeps where each picture got.
  useEffect(() => {
    if (c.saving) setProgress(null);
  }, [c.saving]);

  // Demo posts keep showing their files after publish, so only a signed-in
  // composer frees a file it no longer holds.
  const heldUris = useRef<string[]>([]);
  const uris = [c.mediaAsset, ...c.extraPictures].flatMap((asset) => (asset ? [asset.uri] : []));
  const urisKey = uris.join("\n");
  useEffect(() => {
    const dropped = droppedPictureUris(heldUris.current, uris);
    heldUris.current = uris;
    if (!c.demo) dropped.forEach(c.platform.release);
  }, [urisKey, c.demo]);

  const setPictures = (next: PickedMediaAsset[]) => {
    c.setMedia(next[0]?.uri ?? null);
    c.setMediaAsset(next[0] ?? null);
    c.setExtraPictures(next.slice(1));
    setProgress(null);
    if (c.composerError?.field === "media" || c.composerError?.mediaIndex != null) {
      c.setComposerError(null);
    }
  };

  const setVideo = (asset: PickedMediaAsset) => {
    c.setExtraPictures([]);
    c.setMedia(asset.uri);
    c.setMediaAsset(asset);
  };

  const add = (assets: PickedMediaAsset[], error: PicturePickerError | null) => {
    if (error) c.setSnack(c.mediaErrorMessage(error));
    const plan = planPictureAdd(assets, pictures, limit);
    if (!plan) return;
    if (plan.kind === "video") return setVideo(plan.asset);
    plan.released.forEach((asset) => c.platform.release(asset.uri));
    if (plan.kind === "videoAlone") return c.setSnack(copy.videoAlone);
    if (plan.tooMany) c.setSnack(copy.tooMany(limit));
    if (plan.next) setPictures(plan.next);
  };

  const roomFor = () => pictureRoom(limit, pictures.length);

  const pickWhilePreparing = async (room: number, options: Parameters<PicturePlatform["pick"]>[1]) => {
    setPreparing((count) => count + 1);
    try {
      return await c.platform.pick(room, options);
    } finally {
      setPreparing((count) => count - 1);
    }
  };

  const choose = async () => {
    if (!c.canInteract("pick_media")) return;
    const room = roomFor();
    if (room <= 0) return c.setSnack(copy.tooMany(limit));
    const result = await pickWhilePreparing(room, { picturesOnly: pictures.length > 0 && limit > 1 });
    if (limit <= 1 && result.assets.length) {
      const [asset] = result.assets;
      return isVideoAsset(asset) ? setVideo(asset) : setPictures([asset]);
    }
    add(result.assets, result.error);
  };

  const takePhoto = async () => {
    if (!c.canInteract("take_photo")) return;
    const room = roomFor();
    if (room <= 0) return c.setSnack(copy.tooMany(limit));
    const result = await pickWhilePreparing(1, { camera: true });
    if (limit <= 1 && result.assets.length) return setPictures(result.assets.slice(0, 1));
    add(result.assets, result.error);
  };

  const remove = (index: number) => setPictures(removePicture(pictures, index));

  const removeVideo = () => {
    c.setMedia(null);
    c.setMediaAsset(null);
  };

  const move = (index: number, step: -1 | 1) => {
    const next = movePicture(pictures, index, step);
    if (next) setPictures(next);
  };

  return {
    choose,
    full: picturesFull(limit, pictures.length),
    limit,
    move,
    onProgress: (sent: number[]) => setProgress(sent),
    pictures,
    preparing: preparing > 0,
    progress,
    refusedIndex: c.composerError?.mediaIndex ?? null,
    remove,
    removeVideo,
    takePhoto,
    video,
  };
}

export type ComposerPictures = ReturnType<typeof useComposerPictures>;
