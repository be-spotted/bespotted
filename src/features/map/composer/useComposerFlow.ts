import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { Keyboard } from "react-native";

import type {
  AppLanguage,
  FeedSheetLevel,
  SpotWithMetrics,
} from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { MEETUPS_HUB_ID } from "../../../lib/configConstants";
import { useOperationalFlags } from "../../../lib/OperationalFlagsProvider";
import { topicFromHubId } from "../../../lib/text";
import { SPOT_COMPOSER_COPY } from "../../spots/spotComposerCopy";
import { MAP_COPY } from "../mapCopy";
import type { TrackEvent } from "../session/useMapSession";
import type { MapAlert } from "./useSpotRemoval";
import { readMapCenter, type MapCenter } from "../mapCenter";

export type ComposerFlowInput = {
  activeHubId: string;
  alert: MapAlert;
  camera: RefObject<{
    flyTo: (target: {
      center: [number, number];
      zoom: number;
      duration: number;
    }) => unknown;
  } | null>;
  canInteract: (reason: string) => boolean;
  center: MapCenter;
  draftCoordinate: [number, number];
  editingSpot: SpotWithMetrics | null;
  feedSheetLevel: FeedSheetLevel;
  isDraftDirty: boolean;
  language: AppLanguage;
  resetComposerDraft: () => void;
  saving: boolean;
  setCenter: (center: [number, number]) => void;
  setComposer: (open: boolean) => void;
  setEditingSpot: (spot: SpotWithMetrics | null) => void;
  setIsMeetup: (isMeetup: boolean) => void;
  setPlacing: (placing: boolean) => void;
  setSearchedPlace: (place: [number, number] | null) => void;
  setSnack: (message: string) => void;
  setTopics: Dispatch<SetStateAction<string>>;
  snapFeedSheet: (level: FeedSheetLevel) => void;
  startSpotDraft: (coordinate: [number, number]) => void;
  t: (typeof COPY)[AppLanguage];
  track: TrackEvent;
  userPosition: [number, number] | null;
};

export function useComposerFlow({
  activeHubId,
  alert,
  camera,
  canInteract,
  center,
  draftCoordinate,
  editingSpot,
  feedSheetLevel,
  isDraftDirty,
  language,
  resetComposerDraft,
  saving,
  setCenter,
  setComposer,
  setEditingSpot,
  setIsMeetup,
  setPlacing,
  setSearchedPlace,
  setSnack,
  setTopics,
  snapFeedSheet,
  startSpotDraft,
  t,
  track,
  userPosition,
}: ComposerFlowInput) {
  const operationalFlags = useOperationalFlags();

  // A new post starts at the middle of the map, or at a place chosen on it.
  const startPlacingAt = useCallback((place: [number, number] | null) => {
    if (!operationalFlags.spotCreationEnabled) {
      setSnack(MAP_COPY[language].publishPaused);
      return;
    }
    if (!canInteract("publish")) return;
    const next = place ?? readMapCenter(center);
    track("spot_placement_started", {
      has_user_location: !!userPosition,
      sheet_level: feedSheetLevel,
      hub_id: activeHubId,
    });
    startSpotDraft(next);
    const activeTopic = topicFromHubId(activeHubId);
    if (activeTopic) setTopics(activeTopic);
    if (activeHubId === MEETUPS_HUB_ID) {
      setTopics((value) => (value ? `${value},meetup` : "meetup"));
      setIsMeetup(true);
    }
    setCenter(next);
    snapFeedSheet("peek");
    setComposer(false);
    setPlacing(true);
    setSearchedPlace(null);
    camera.current?.flyTo({ center: next, zoom: 15, duration: 450 });
  }, [
    activeHubId,
    canInteract,
    center,
    feedSheetLevel,
    language,
    operationalFlags.spotCreationEnabled,
    setSnack,
    snapFeedSheet,
    startSpotDraft,
    track,
    userPosition,
  ]);
  const startPlacing = useCallback(() => startPlacingAt(null), [startPlacingAt]);

  const continueToComposer = useCallback(() => {
    setPlacing(false);
    setComposer(true);
  }, [setComposer, setPlacing]);

  const backToPlacement = useCallback(() => {
    if (editingSpot) return;
    Keyboard.dismiss();
    setComposer(false);
    setPlacing(true);
    camera.current?.flyTo({ center: draftCoordinate, zoom: 15, duration: 300 });
  }, [camera, draftCoordinate, editingSpot, setComposer, setPlacing]);

  const discardComposer = useCallback(() => {
    Keyboard.dismiss();
    resetComposerDraft();
    setEditingSpot(null);
    setComposer(false);
    setPlacing(false);
  }, [resetComposerDraft, setComposer, setEditingSpot, setPlacing]);

  // A post being sent cannot be called back, so closing waits for it.
  const requestDiscardComposer = useCallback(() => {
    if (saving) return;
    if (!isDraftDirty) {
      discardComposer();
      return;
    }
    const copy = SPOT_COMPOSER_COPY[language];
    alert(copy.discardTitle, copy.discardBody, [
      { text: t.cancel, style: "cancel" },
      { text: copy.discard, style: "destructive", onPress: discardComposer },
    ]);
  }, [alert, discardComposer, isDraftDirty, language, saving, t.cancel]);

  return {
    backToPlacement,
    continueToComposer,
    requestDiscardComposer,
    startPlacing,
    startPlacingAt,
  };
}
