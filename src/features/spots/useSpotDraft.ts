import { useCallback, useMemo, useState } from "react";
import type { Dispatch, SetStateAction } from "react";

import type { PickedMediaAsset, SpotVisibility } from "../../app/types";

export type SpotSubmissionState =
  | "idle"
  | "submitting"
  | "blocked"
  | "unavailable"
  | "failed";
export type SpotComposerField =
  | "caption"
  | "topics"
  | "meetupAt"
  | "publishAt"
  | "profile"
  | "media";
export type SpotComposerError = {
  code: string;
  field: SpotComposerField | null;
  message: string;
  retryable: boolean;
  /** The picture of several the server refused, from 0. */
  mediaIndex?: number | null;
};

export type SpotDraft = {
  coordinate: [number, number];
  placeName: string | null;
  caption: string;
  topics: string;
  isMeetup: boolean;
  isAnonymous: boolean;
  meetupAt: string;
  /** ISO start of the event, or null when it has none (the mobile app sends text). */
  meetupStartsAt: string | null;
  ttlHours: number;
  visibility: SpotVisibility;
  media: string | null;
  mediaAsset: PickedMediaAsset | null;
  /** Pictures after mediaAsset, in order; only the web composer adds them. */
  extraPictures: PickedMediaAsset[];
  /** ISO time to publish at, or null to publish now. */
  publishAt: string | null;
};

type DraftInput = Partial<Omit<SpotDraft, "coordinate">> & {
  coordinate: [number, number];
};

const resolveAction = <T,>(action: SetStateAction<T>, current: T) =>
  typeof action === "function"
    ? (action as (previous: T) => T)(current)
    : action;

const assetSignature = (asset: PickedMediaAsset) => ({
  duration: asset.duration,
  fileName: asset.fileName,
  fileSize: asset.fileSize,
  mimeType: asset.mimeType,
  type: asset.type,
  uri: asset.uri,
});

const signature = (draft: SpotDraft) =>
  JSON.stringify({
    ...draft,
    mediaAsset: draft.mediaAsset ? assetSignature(draft.mediaAsset) : null,
    extraPictures: draft.extraPictures.map(assetSignature),
  });

export function useSpotDraft(
  initialCoordinate: [number, number],
  initialTtlHours: number,
) {
  const emptyDraft = useCallback(
    (coordinate: [number, number]): SpotDraft => ({
      coordinate,
      placeName: null,
      caption: "",
      topics: "",
      isMeetup: false,
      isAnonymous: false,
      meetupAt: "",
      meetupStartsAt: null,
      ttlHours: initialTtlHours,
      visibility: "public",
      media: null,
      mediaAsset: null,
      extraPictures: [],
      publishAt: null,
    }),
    [initialTtlHours],
  );
  const [draft, setDraft] = useState<SpotDraft>(() => emptyDraft(initialCoordinate));
  const [baseline, setBaseline] = useState(() => signature(emptyDraft(initialCoordinate)));
  const [captionTouched, setCaptionTouched] = useState(false);
  const [composerError, setComposerError] = useState<SpotComposerError | null>(null);
  const [submissionState, setSubmissionState] =
    useState<SpotSubmissionState>("idle");

  const update = useCallback(
    <K extends keyof SpotDraft>(field: K, action: SetStateAction<SpotDraft[K]>) => {
      setDraft((current) => ({
        ...current,
        [field]: resolveAction(action, current[field]),
      }));
    },
    [],
  );

  const setCaption: Dispatch<SetStateAction<string>> = useCallback(
    (value) => {
      update("caption", value);
      setComposerError((current) =>
        current?.field === "caption" ? null : current,
      );
    },
    [update],
  );
  const setTopics: Dispatch<SetStateAction<string>> = useCallback(
    (value) => update("topics", value),
    [update],
  );
  const setIsMeetup: Dispatch<SetStateAction<boolean>> = useCallback(
    (value) => update("isMeetup", value),
    [update],
  );
  // An anonymous post is always public: the server rejects any other visibility.
  const setIsAnonymous: Dispatch<SetStateAction<boolean>> = useCallback(
    (value) =>
      setDraft((current) => {
        const isAnonymous = resolveAction(value, current.isAnonymous);
        return {
          ...current,
          isAnonymous,
          visibility: isAnonymous ? "public" : current.visibility,
        };
      }),
    [],
  );
  const setMeetupAt: Dispatch<SetStateAction<string>> = useCallback(
    (value) => update("meetupAt", value),
    [update],
  );
  const setMeetupStartsAt: Dispatch<SetStateAction<string | null>> = useCallback(
    (value) => {
      update("meetupStartsAt", value);
      setComposerError((current) => (current?.field === "meetupAt" ? null : current));
    },
    [update],
  );
  const setSpotTtlHours: Dispatch<SetStateAction<number>> = useCallback(
    (value) => update("ttlHours", value),
    [update],
  );
  const setSpotVisibility: Dispatch<SetStateAction<SpotVisibility>> = useCallback(
    (value) => update("visibility", value),
    [update],
  );
  const setMedia: Dispatch<SetStateAction<string | null>> = useCallback(
    (value) => {
      update("media", value);
      setComposerError((current) =>
        current?.field === "media" ? null : current,
      );
    },
    [update],
  );
  const setMediaAsset: Dispatch<SetStateAction<PickedMediaAsset | null>> = useCallback(
    (value) => update("mediaAsset", value),
    [update],
  );
  const setExtraPictures: Dispatch<SetStateAction<PickedMediaAsset[]>> = useCallback(
    (value) => update("extraPictures", value),
    [update],
  );
  const setPublishAt: Dispatch<SetStateAction<string | null>> = useCallback(
    (value) => {
      update("publishAt", value);
      setComposerError((current) =>
        current?.field === "publishAt" ? null : current,
      );
    },
    [update],
  );
  const setDraftPlaceName: Dispatch<SetStateAction<string | null>> = useCallback(
    (value) => update("placeName", value),
    [update],
  );
  const setDraftCoordinate: Dispatch<SetStateAction<[number, number]>> = useCallback(
    (value) => {
      setDraft((current) => ({
        ...current,
        coordinate: resolveAction(value, current.coordinate),
        placeName: null,
      }));
    },
    [],
  );
  const setDraftCoordinateFromMap = useCallback((coordinate: [number, number]) => {
    setDraft((current) => {
      const sameSelectedPoint =
        Math.abs(current.coordinate[0] - coordinate[0]) < 0.000001 &&
        Math.abs(current.coordinate[1] - coordinate[1]) < 0.000001;
      return {
        ...current,
        coordinate,
        placeName: sameSelectedPoint ? current.placeName : null,
      };
    });
  }, []);

  const startSpotDraft = useCallback(
    (coordinate: [number, number]) => {
      const next = emptyDraft(coordinate);
      setDraft(next);
      setBaseline(signature(next));
      setCaptionTouched(false);
      setComposerError(null);
      setSubmissionState("idle");
    },
    [emptyDraft],
  );
  const loadSpotDraft = useCallback(
    (input: DraftInput) => {
      const next = { ...emptyDraft(input.coordinate), ...input };
      setDraft(next);
      setBaseline(signature(next));
      setCaptionTouched(false);
      setComposerError(null);
      setSubmissionState("idle");
    },
    [emptyDraft],
  );
  const resetSpotDraft = useCallback(() => {
    startSpotDraft(initialCoordinate);
  }, [initialCoordinate, startSpotDraft]);
  const markSpotDraftClean = useCallback(() => setBaseline(signature(draft)), [draft]);
  const isDraftDirty = useMemo(() => signature(draft) !== baseline, [baseline, draft]);
  const saving = submissionState === "submitting";
  const setSaving: Dispatch<SetStateAction<boolean>> = useCallback((value) => {
    setSubmissionState((current) => {
      const next = resolveAction(value, current === "submitting");
      if (next) return "submitting";
      return current === "submitting" ? "idle" : current;
    });
  }, []);

  return {
    caption: draft.caption,
    captionTouched,
    composerError,
    draft,
    draftCoordinate: draft.coordinate,
    draftPlaceName: draft.placeName,
    isDraftDirty,
    isMeetup: draft.isMeetup,
    isAnonymous: draft.isAnonymous,
    loadSpotDraft,
    markSpotDraftClean,
    media: draft.media,
    mediaAsset: draft.mediaAsset,
    extraPictures: draft.extraPictures,
    meetupAt: draft.meetupAt,
    meetupStartsAt: draft.meetupStartsAt,
    publishAt: draft.publishAt,
    resetSpotDraft,
    saving,
    setCaption,
    setCaptionTouched,
    setComposerError,
    setDraftCoordinate,
    setDraftCoordinateFromMap,
    setDraftPlaceName,
    setIsMeetup,
    setIsAnonymous,
    setMedia,
    setMediaAsset,
    setExtraPictures,
    setMeetupAt,
    setMeetupStartsAt,
    setPublishAt,
    setSaving,
    setSpotTtlHours,
    setSpotVisibility,
    setSubmissionState,
    setTopics,
    spotTtlHours: draft.ttlHours,
    spotVisibility: draft.visibility,
    startSpotDraft,
    submissionState,
    topics: draft.topics,
  };
}
