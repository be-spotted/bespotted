import { useEffect, useState } from "react";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import type { ComposerOption } from "../../spots/composerChips";
import { composerSheetStops, type ComposerLevel } from "../../spots/composerSheetStops";
import { APP_PICTURES } from "../../spots/mediaPicker";
import { useCaptionTopics, withTopicsInCaption } from "../../spots/useCaptionTopics";
import {
  useComposerPictures,
  type ComposerPicturesInput,
  type PicturePickerError,
} from "../../spots/useComposerPictures";
import type { SpotDraft } from "../../spots/useSpotDraft";
import { MAP_COPY } from "../mapCopy";
import { withExtras } from "../screen/withExtras";
import { composerSheet } from "./composerSheetHeight";

export type ComposerSlotStateInput = {
  bottomUiInset: number;
  composer: boolean;
  editingSpot: SpotWithMetrics | null;
  placing: boolean;
  requestDiscardComposer: () => void;
  setPlacing: (placing: boolean) => void;
  windowHeight: number;
};

// The app's composer state around the shared draft: one step, as on the web.
// A new post keeps its pin movable on the map (placing stays on while the
// form is open) and the form docks as a bottom sheet with three stops; the
// post editor covers the screen. Back closes an open option first, then a
// lowered sheet comes back up, then the composer asks to discard.
export function useComposerSlotState({
  bottomUiInset,
  composer,
  editingSpot,
  placing,
  requestDiscardComposer,
  setPlacing,
  windowHeight,
}: ComposerSlotStateInput) {
  const [composerOption, setComposerOption] = useState<ComposerOption | null>(null);
  const [composerLevel, setComposerLevel] = useState<ComposerLevel>("expanded");
  const composerDocked = composer && placing && !editingSpot;

  useEffect(() => {
    if (composer) return;
    setComposerOption(null);
    setComposerLevel("expanded");
    setPlacing(false);
  }, [composer]);

  const composerBack = () => {
    if (composerOption) return setComposerOption(null);
    if (composerDocked && composerLevel === "peek") return setComposerLevel("expanded");
    requestDiscardComposer();
  };

  const stops = composerSheetStops(windowHeight, bottomUiInset);
  const dockedHeight = !composerDocked ? null : composerLevel === "peek" ? stops.peek : stops.expanded;
  useEffect(() => {
    composerSheet.set(dockedHeight);
  }, [dockedHeight]);
  useEffect(() => () => composerSheet.set(null), []);

  return {
    composerBack,
    composerDocked,
    composerLevel,
    composerOption,
    composerStops: { ...stops, full: windowHeight },
    discardComposer: requestDiscardComposer,
    setComposerLevel,
    setComposerOption,
  };
}

export type ComposerSlotState = ReturnType<typeof useComposerSlotState>;

export const composerMediaError = (
  error: PicturePickerError,
  t: (typeof COPY)[AppLanguage],
  language: AppLanguage,
) => {
  if (error === "image_too_large") return t.imageTooLarge;
  if (error === "video_too_large") return t.mediaTooLarge;
  if (error === "video_too_long") return t.videoTooLong;
  if (error === "permission_denied") return MAP_COPY[language].cameraDenied;
  return t.mediaUnsupported;
};

type DraftInput = Partial<SpotDraft> & { coordinate: [number, number] };

export type ComposerSlotInput = ComposerSlotStateInput &
  Omit<ComposerPicturesInput, "mediaErrorMessage" | "platform"> &
  Parameters<typeof useCaptionTopics>[0] & {
    loadSpotDraft: (draft: DraftInput) => void;
    t: (typeof COPY)[AppLanguage];
  };

// Everything the map screen adds to its context for the composer: the slot
// state, the picture row, topics read from the caption's #tags, and Back.
export function useComposerSlot(input: ComposerSlotInput) {
  const slot = useComposerSlotState(input);
  const photoRow = useComposerPictures(
    withExtras<Parameters<typeof useComposerPictures>[0]>(input, {
      mediaErrorMessage: (error) => composerMediaError(error, input.t, input.language),
      platform: APP_PICTURES,
    }),
  );
  const topics = useCaptionTopics(input);
  // The input inherits from the screen context, which later takes this slot's
  // own loadSpotDraft; reading it at call time would call itself.
  const loadDraft = input.loadSpotDraft;
  return {
    ...slot,
    backToPlacement: slot.composerBack,
    chooseMedia: photoRow.choose,
    loadSpotDraft: (draft: DraftInput) => loadDraft(withTopicsInCaption(draft)),
    photoRow,
    picturesPreparing: photoRow.preparing,
    takePhoto: photoRow.takePhoto,
    topics,
  };
}
