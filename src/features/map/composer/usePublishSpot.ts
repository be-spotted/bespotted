import AsyncStorage from "@react-native-async-storage/async-storage";
import { Keyboard } from "react-native";

import type {
  AppLanguage,
  FeedSheetLevel,
  PickedMediaAsset,
  Spot,
  SpotVisibility,
  SpotWithMetrics,
} from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import type { BespottedApi } from "../../../lib/api/client";
import { DEMO_STORE } from "../../../lib/config";
import {
  mediaKindForAsset,
  mediaMimeTypeForAsset,
  spotMediaFor,
} from "../../../lib/media";
import {
  publishSpot as publishSpotRequest,
  scheduleSpot as scheduleSpotRequest,
} from "../../spots/publishSpot";
import {
  formatPublishAt,
  publishAtProblem,
  SCHEDULE_COPY,
} from "../../spots/schedule";
import { EVENT_TIME_COPY, eventExpiresAt, eventStartProblem } from "../../spots/eventTime";
import { isLocalOnlySpot, normalizeSpotList } from "../../spots/storage";
import { isNewById } from "../../spots/submitGuard";
import { prepareSpotTopics } from "../../spots/topics";
import type { SpotComposerError, SpotDraft } from "../../spots/useSpotDraft";
import { useSubmitGuard } from "../../spots/useSubmitGuard";
import { MAP_COPY } from "../mapCopy";
import type { TrackEvent } from "../session/useMapSession";
import {
  PUBLISH_ATTEMPT_COOLDOWN_MS,
  publishFailure,
  type PublishFailure,
  spotCreatedProperties,
} from "./publishLogic";

type StateSetter<T> = (value: T | ((previous: T) => T)) => void;

export type PublishSpotInput = {
  api: BespottedApi;
  canInteract: (reason: string) => boolean;
  caption: string;
  currentUserId: string;
  demo: boolean;
  draft: SpotDraft;
  draftCoordinate: [number, number];
  effectiveUserAvatar: string | null;
  isMeetup: boolean;
  language: AppLanguage;
  lastPublishAttemptRef: { current: number };
  loadHubs: () => unknown;
  makeSpotWithMetrics: (spot: Spot) => SpotWithMetrics;
  media: string | null;
  mediaAsset: PickedMediaAsset | null;
  meetupAt: string;
  onMediaPublished?: (kind: "image" | "video") => void;
  onPictureProgress?: (sent: number[]) => void;
  onScheduled?: () => void;
  // Picked photos still being copied: a post sent now would go without them.
  picturesPreparing?: boolean;
  profileHandle: string;
  resetComposerDraft: () => void;
  saving: boolean;
  setCaptionTouched: (touched: boolean) => void;
  setComposer: (open: boolean) => void;
  setComposerError: (error: SpotComposerError | null) => void;
  setSaving: (saving: boolean) => void;
  setSelected: (spot: SpotWithMetrics | null) => void;
  setSnack: (message: string) => void;
  setSpots: StateSetter<Spot[]>;
  // Where the new post is shown; without it its detail opens.
  showPublished?: (spot: SpotWithMetrics) => void;
  setSubmissionState: (state: PublishFailure["submissionState"]) => void;
  snapFeedSheet: (level: FeedSheetLevel) => void;
  spotTtlHours: number;
  spotVisibility: SpotVisibility;
  spots: Spot[];
  t: (typeof COPY)[AppLanguage];
  topics: string;
  track: TrackEvent;
  userName: string;
  writeSpotCache: (spots: Spot[]) => Promise<void>;
};

export function usePublishSpot({
  api,
  canInteract,
  caption,
  currentUserId,
  demo,
  draft,
  draftCoordinate,
  effectiveUserAvatar,
  isMeetup,
  language,
  lastPublishAttemptRef,
  loadHubs,
  makeSpotWithMetrics,
  media,
  mediaAsset,
  meetupAt,
  onMediaPublished,
  onPictureProgress,
  onScheduled,
  picturesPreparing = false,
  profileHandle,
  resetComposerDraft,
  saving,
  setCaptionTouched,
  setComposer,
  setComposerError,
  setSaving,
  setSelected,
  setSnack,
  setSpots,
  setSubmissionState,
  showPublished,
  snapFeedSheet,
  spotTtlHours,
  spotVisibility,
  spots,
  t,
  topics,
  track,
  userName,
  writeSpotCache,
}: PublishSpotInput) {
  const copy = MAP_COPY[language];
  const publishGuard = useSubmitGuard();

  const publishOnce = async () => {
    if (!canInteract("publish")) return;
    if (saving || picturesPreparing) return;
    if (!caption.trim()) {
      setCaptionTouched(true);
      setComposerError({
        code: "validation_error",
        field: "caption",
        message: copy.publishCaptionRequired,
        retryable: false,
      });
      return;
    }
    if (isMeetup && !media) {
      setComposerError({
        code: "validation_error",
        field: "media",
        message: copy.publishEventMediaRequired,
        retryable: false,
      });
      return;
    }
    Keyboard.dismiss();
    const prepared = prepareSpotTopics(topics);
    if (prepared.error) {
      setComposerError({
        code: "validation_error",
        field: "topics",
        message:
          prepared.error === "too_many" ? t.tooManyTopics : t.topicsTooLong,
        retryable: false,
      });
      return;
    }
    const now = Date.now();
    // Demo posts live on the device, so there is nothing to plan them with.
    const publishAt = demo ? null : draft.publishAt;
    const scheduleProblem = publishAt ? publishAtProblem(publishAt, now) : null;
    if (scheduleProblem) {
      setComposerError({
        code: "validation_error",
        field: "publishAt",
        message: SCHEDULE_COPY[language].problems[scheduleProblem],
        retryable: false,
      });
      return;
    }
    const liveAt = publishAt ? new Date(publishAt).getTime() : now;
    const eventStart =
      isMeetup && draft.meetupStartsAt ? new Date(draft.meetupStartsAt).getTime() : null;
    const eventProblem =
      eventStart === null ? null : eventStartProblem(eventStart, liveAt, !!publishAt);
    if (eventProblem) {
      setComposerError({
        code: "validation_error",
        field: "meetupAt",
        message: EVENT_TIME_COPY[language].problems[eventProblem],
        retryable: false,
      });
      return;
    }
    if (now - lastPublishAttemptRef.current < PUBLISH_ATTEMPT_COOLDOWN_MS)
      return;
    lastPublishAttemptRef.current = now;
    const preparedTopics = prepared.normalized;
    setComposerError(null);
    setSaving(true);
    let published: Spot;
    let isNewSpot = true;
    const makeLocalSpot = (): Spot => ({
      id: `local-spot-${Date.now()}`,
      latitude: draftCoordinate[1],
      longitude: draftCoordinate[0],
      caption: caption.trim(),
      topics: preparedTopics,
      isMeetup,
      isAnonymous: !!draft.isAnonymous,
      meetupAt: meetupAt.trim() || null,
      meetupStartsAt: eventStart === null ? null : new Date(eventStart).toISOString(),
      mediaKind: mediaAsset ? mediaKindForAsset(mediaAsset) : null,
      mediaUrl: media,
      mediaMime: mediaAsset ? mediaMimeTypeForAsset(mediaAsset) : null,
      imageUrl:
        mediaAsset && mediaKindForAsset(mediaAsset) === "image" ? media : null,
      authorId: currentUserId || "local-user",
      authorHandle: profileHandle || undefined,
      authorName: userName,
      authorAvatar: effectiveUserAvatar,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(
        eventStart === null ? Date.now() + spotTtlHours * 3600000 : eventExpiresAt(eventStart, Date.now()),
      ).toISOString(),
      visibility: spotVisibility,
      mine: true,
      likesCount: 0,
      savesCount: 0,
      repliesCount: 0,
      liked: false,
      saved: false,
    });
    try {
      if (demo) {
        const spot = makeLocalSpot();
        const mine = [spot, ...spots.filter((s) => s.authorId === "demo-user")];
        await AsyncStorage.setItem(DEMO_STORE, JSON.stringify(mine));
        setSpots((prev) => [spot, ...prev]);
        published = spot;
      } else if (publishAt) {
        const scheduled = await scheduleSpotRequest({
          api,
          authorAvatar: effectiveUserAvatar,
          authorName: userName,
          draft,
          preparedTopics,
          publishAt,
          onPictureProgress,
        });
        resetComposerDraft();
        setComposer(false);
        track("spot_scheduled", {
          hours_ahead: Math.max(
            1,
            Math.round((new Date(scheduled.publishAt).getTime() - now) / 3_600_000),
          ),
          has_media: !!scheduled.mediaKind,
          is_anonymous: scheduled.isAnonymous,
          is_meetup: scheduled.isMeetup,
        });
        onScheduled?.();
        setSnack(
          SCHEDULE_COPY[language].scheduled(
            formatPublishAt(scheduled.publishAt, language),
          ),
        );
        return;
      } else {
        const created = await publishSpotRequest({
          api,
          authorAvatar: effectiveUserAvatar,
          authorName: userName,
          draft,
          preparedTopics,
          onPictureProgress,
        });
        isNewSpot = isNewById(spots, created);
        setSpots((prev) => {
          const next = normalizeSpotList([created, ...prev]);
          void writeSpotCache(next);
          return next;
        });
        published = created;
      }
      resetComposerDraft();
      setComposer(false);
      if (isNewSpot) {
        track(
          "spot_created",
          spotCreatedProperties({
            localOnly: isLocalOnlySpot(published),
            mediaAsset,
            mediaKind: spotMediaFor(published)?.kind,
            published,
            spotTtlHours,
            spotVisibility,
          }),
        );
        const publishedKind = spotMediaFor(published)?.kind;
        if (!demo && publishedKind) onMediaPublished?.(publishedKind);
      }
      (showPublished ?? setSelected)(makeSpotWithMetrics(published));
      snapFeedSheet("peek");
      void loadHubs();
      setSnack(copy.published);
    } catch (error: unknown) {
      lastPublishAttemptRef.current = 0;
      const failure = publishFailure(error, {
        mediaUnsupported: t.mediaUnsupported,
        mediaRejected: t.mediaRejected,
        publishFailed: copy.publishFailed,
        publishPaused: copy.publishPaused,
      }, language);
      setSubmissionState(failure.submissionState);
      if (failure.touchCaption) setCaptionTouched(true);
      setComposerError(failure.composerError);
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    await publishGuard.run(publishOnce);
  };

  return { publish };
}
