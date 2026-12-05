import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";

import type { SpotWithMetrics } from "@shared/app/types";
import { useComposerFlow } from "@shared/features/map/composer/useComposerFlow";
import { usePublishSpot } from "@shared/features/map/composer/usePublishSpot";
import { useSpotRemoval } from "@shared/features/map/composer/useSpotRemoval";
import { levelStartZoom } from "@shared/features/map/mapLevels";
import {
  isLocalOnlySpot,
  normalizeSpotList,
} from "@shared/features/spots/storage";
import { useCaptionTopics, withTopicsInCaption } from "@shared/features/spots/useCaptionTopics";
import { useSpotEditor, type SpotEditorContext } from "@shared/features/spots/useSpotEditor";
import { queryKeys } from "@shared/lib/query/queryKeys";

import {
  DEMO_STORE,
  SPOT_TTL_OPTIONS,
} from "../../../lib/config";
import { picturesPreparing, subscribePicturesPreparing, type MediaPickerError } from "../../../lib/mediaPicker";
import { useComposerPictures } from "../../spots/useComposerPictures";
import { Alert } from "../../../ui/AlertHost";
import type { AnalyticsProperties } from "../../../lib/analytics";
import { offsetAboveSheet } from "@shared/features/map/feed/sheetStops";
import { prefersReducedMotion } from "../motionTokens";
import { pinLanding } from "@shared/features/map/pinLanding";
import { useComposerDraftMemory } from "./useComposerDraftMemory";
import type { useComposerOption } from "./useComposerOption";
import type { useComposerStops } from "./useComposerStops";
import type { MessagesCtx } from "./useMessagesController";

const PLACING_ZOOM = levelStartZoom("spots");

export function useComposerController(c: MessagesCtx) {
  const {
    api,
    canInteract,
    demo,
    t,
    track,
    setSnack,
    setTopics,
    setIsMeetup,
    setComposer,
    mapRef,
    editingSpot,
    resetComposerDraft,
    setEditingSpot,
    spots,
    setSpots,
    setProfileSpots,
    setSelected,
    writeSpotCache,
    setMedia,
    setMediaAsset,
  } = c;
  const latest = useRef(c);
  latest.current = c;
  // The shared flow flies to the new pin as the composer opens, and on a phone
  // the sheet then covers the lower half, so the pin goes to the map above it.
  // The web lands where every post nearby is its own pin, or keeps a closer zoom.
  // Discarding the new post eases the map back to the camera it had before,
  // the same move as the way in. It counts as a place chosen on purpose, so
  // the card row coming back keeps its card but leaves this camera alone.
  // A published post keeps the camera on it.
  const cameraBefore = useRef<{ center: [number, number]; zoom: number; duration: number } | null>(null);
  useEffect(() => {
    if (!c.composer) cameraBefore.current = null;
  }, [c.composer]);
  const camera = useMemo(
    () => ({
      current: {
        flyTo: (target: { center: [number, number]; zoom: number; duration: number }) => {
          const { composerSnapPoints, wide } = latest.current;
          const current = mapRef.current?.getCamera();
          if (current && !cameraBefore.current) {
            cameraBefore.current = { center: current.center, zoom: current.zoom, duration: target.duration };
          }
          const zoom = Math.max(mapRef.current?.getZoom() ?? 0, PLACING_ZOOM);
          mapRef.current?.flyTo(
            wide ? { ...target, zoom } : { ...target, zoom, offset: offsetAboveSheet(composerSnapPoints.expanded) },
          );
        },
      },
    }),
    [mapRef],
  );
  const { requestDiscardComposer, startPlacing, startPlacingAt } = useComposerFlow({
    ...c,
    alert: Alert.alert,
    camera,
    resetComposerDraft: () => {
      c.resetComposerDraft();
      const before = cameraBefore.current;
      cameraBefore.current = null;
      if (!before) return;
      c.choseMapPlace();
      mapRef.current?.flyTo(before);
    },
    // Placing is derived from the open composer on the web, so starting to
    // place a pin opens the composer and there is nothing else to set.
    setPlacing: (placing) => {
      if (placing) setComposer(true);
    },
  });
  useComposerDraftMemory({ ...c, startPlacingAt });
  const removal = useSpotRemoval({ ...c, alert: Alert.alert });

  const mediaErrorMessage = (error: MediaPickerError) => {
    if (error === "image_too_large") return t.imageTooLarge;
    if (error === "video_too_large") return t.mediaTooLarge;
    if (error === "video_too_long") return t.videoTooLong;
    return t.mediaUnsupported;
  };

  const photoRow = useComposerPictures({ ...c, mediaErrorMessage, setSnack: (message) => setSnack(message) });
  const preparingPictures = useSyncExternalStore(subscribePicturesPreparing, picturesPreparing);

  const topics = useCaptionTopics(c);

  const queryClient = useQueryClient();
  // A new post lands on the map (pinLanding.ts). On a phone the map is the
  // whole view, so the post is shown there with its card, the same way as
  // "Pokaż na mapie", instead of opened. That hook comes after this one, and
  // it has to run in the update that closes the composer: the card row then
  // mounts with nothing to put back.
  const showOnMap = useRef<(spot: SpotWithMetrics) => void>(() => undefined);
  const { publish: publishNew } = usePublishSpot({
    ...c,
    showPublished: (spot) => {
      if (!prefersReducedMotion()) pinLanding.mark(spot.id);
      if (c.wide) setSelected(spot);
      else showOnMap.current(spot);
    },
    topics,
    onPictureProgress: photoRow.onProgress,
    onScheduled: () =>
      void queryClient.invalidateQueries({ queryKey: queryKeys.scheduledSpots(c.currentUserId) }),
  });

  const editorCtx = {
    language: c.language,
    setReplying: c.setReplying,
    AsyncStorage,
    DEMO_STORE,
    SPOT_TTL_OPTIONS,
    api,
    canInteract,
    caption: c.caption,
    composer: c.composer,
    demo,
    editingSpot,
    isLocalOnlySpot,
    isMeetup: c.isMeetup,
    loadHubs: c.loadHubs,
    loadSpotDraft: (draft: Parameters<typeof c.loadSpotDraft>[0]) => c.loadSpotDraft(withTopicsInCaption(draft)),
    makeSpotWithMetrics: c.makeSpotWithMetrics,
    meetupAt: c.meetupAt,
    meetupStartsAt: c.meetupStartsAt,
    normalizeSpotList,
    profileSpots: c.profileSpots,
    resetComposerDraft,
    setCaption: c.setCaption,
    setCaptionTouched: c.setCaptionTouched,
    setComposer,
    setComposerError: c.setComposerError,
    setEditingSpot,
    setIsMeetup,
    setMedia,
    setMediaAsset,
    setMeetupAt: c.setMeetupAt,
    setProfileSpots,
    setSaving: c.setSaving,
    setSelected,
    setSnack: (message: string) => setSnack(message),
    setSpotTtlHours: c.setSpotTtlHours,
    setSpotVisibility: c.setSpotVisibility,
    setSpots,
    setTopics,
    setSubmissionState: c.setSubmissionState,
    spotTtlHours: c.spotTtlHours,
    spotVisibility: c.spotVisibility,
    spots,
    t,
    topics,
    track: (event: string, properties?: AnalyticsProperties) => track(event, properties),
    writeSpotCache,
    publish: publishNew,
  } as SpotEditorContext;
  useSpotEditor(editorCtx);

  return {
    ...removal,
    requestDiscardComposer,
    startPlacing,
    startPlacingAt,
    chooseMedia: photoRow.choose,
    openSpotEditor: editorCtx.openSpotEditor as (spot: SpotWithMetrics) => void,
    publish: async () => {
      if (!picturesPreparing()) await (editorCtx.publish as () => Promise<void>)();
    },
    takePhoto: photoRow.takePhoto,
    photoRow,
    preparingPictures,
    bindShowOnMap: (show: (spot: SpotWithMetrics) => void) => {
      showOnMap.current = show;
    },
  };
}

export type ComposerCtx = MessagesCtx &
  ReturnType<typeof useComposerController> &
  ReturnType<typeof useComposerStops> &
  ReturnType<typeof useComposerOption>;
