import type { CameraRef } from "@maplibre/maplibre-react-native";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import { useCallback, useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { Share } from "react-native";

import type {
  AppLanguage,
  Spot,
  SpotWithMetrics,
} from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import type { BespottedApi } from "../../../lib/api/client";
import { spotDeepLinkFor } from "../../../lib/config";
import { SHARE_COPY } from "../../../i18n/shareCopy";
import { takeSignInReturn } from "../../auth/signInReturn";
import { postSharePayload } from "../../share/postSharePayload";
import { usePushNotifications } from "../../notifications/usePushNotifications";
import { isLocalOnlySpot } from "../../spots/storage";
import type { TrackEvent } from "../session/useMapSession";
import { spotOpenedMetrics } from "./spotDetailLogic";
import { useSpotDeepLink } from "./useSpotDeepLink";

const LINK_MOVE_MS = 500;

export type SpotDetailInput = {
  api: BespottedApi;
  camera: RefObject<CameraRef | null>;
  currentUserId?: string | null;
  demo: boolean;
  language: AppLanguage;
  makeSpotWithMetrics: (spot: Spot) => SpotWithMetrics;
  noteLocationInteraction: () => void;
  markNotificationsRead: (spotId?: string) => Promise<void>;
  openNotifications: () => void;
  readOnlyGuest: boolean;
  recordSpotOpen?: (spot: SpotWithMetrics) => void;
  setSelected: Dispatch<SetStateAction<SpotWithMetrics | null>>;
  setSnack: (message: string) => void;
  spotsById: Map<string, SpotWithMetrics>;
  t: (typeof COPY)[AppLanguage];
  track: TrackEvent;
};

export function useSpotDetail({
  api,
  camera,
  currentUserId,
  demo,
  language,
  makeSpotWithMetrics,
  markNotificationsRead,
  noteLocationInteraction,
  openNotifications,
  readOnlyGuest,
  recordSpotOpen,
  setSelected,
  setSnack,
  spotsById,
  t,
  track,
}: SpotDetailInput) {
  const [spotOpenRequest, setSpotOpenRequest] = useState(0);
  const openSpotDetail = useCallback(
    (spot: SpotWithMetrics) => {
      track("spot_opened", {
        local_only: isLocalOnlySpot(spot),
        ...spotOpenedMetrics(spot),
      });
      recordSpotOpen?.(spot);
      noteLocationInteraction();
      setSelected(spot);
      setSpotOpenRequest((count) => count + 1);
    },
    [noteLocationInteraction, recordSpotOpen, setSelected, track],
  );
  // Opening a post leaves the map where it is, so Back finds it there. Only a
  // link moves it: the person may never have looked at that place.
  const showLinkedSpot = useCallback(
    (spot: SpotWithMetrics) => {
      openSpotDetail(spot);
      camera.current?.easeTo({ center: [spot.longitude, spot.latitude], duration: LINK_MOVE_MS });
    },
    [camera, openSpotDetail],
  );

  const closeSpotDetail = useCallback(() => setSelected(null), [setSelected]);

  const { publishDeepLink } = useSpotDeepLink({
    api,
    demo,
    language,
    makeSpotWithMetrics,
    readOnlyGuest,
    setSelected,
    setSnack,
    showSpot: showLinkedSpot,
    spotsById,
  });

  usePushNotifications({
    api,
    userId: currentUserId ?? "",
    demo,
    language,
    onOpenSpot: (spotId: string) => {
      void markNotificationsRead(spotId);
      publishDeepLink(spotDeepLinkFor(spotId));
    },
    onOpenNotifications: openNotifications,
  });

  useEffect(() => {
    let active = true;
    let receivedRuntimeEvent = false;
    const publish = (url: string) => {
      if (active) publishDeepLink(url);
    };
    const subscription = Linking.addEventListener("url", ({ url }) => {
      receivedRuntimeEvent = true;
      publish(url);
    });
    // Signed in from an open post: that post again, not the link the app started with.
    const back = readOnlyGuest ? null : takeSignInReturn();
    if (back) {
      receivedRuntimeEvent = true;
      publish(spotDeepLinkFor(back));
    }
    void Linking.getInitialURL()
      .then((url) => {
        if (!receivedRuntimeEvent && url) publish(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      subscription.remove();
    };
  }, [publishDeepLink, readOnlyGuest]);

  // The system share sheet with the caption and the post's web link, as on
  // the web; if it cannot open, the link is copied instead.
  const shareSpot = async (spot: Spot) => {
    const payload = postSharePayload(spot, language);
    track("spot_share_started", { local_only: isLocalOnlySpot(spot), method: "native" });
    try {
      await Share.share({ title: payload.title, message: payload.message });
    } catch {
      try {
        await Clipboard.setStringAsync(payload.link);
        setSnack(t.linkCopied);
      } catch {
        setSnack(SHARE_COPY[language].copyFailed);
      }
    }
  };

  return { closeSpotDetail, openSpotDetail, shareSpot, spotOpenRequest };
}
