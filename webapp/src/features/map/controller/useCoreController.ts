import { useCallback, useEffect, useMemo, useState } from "react";

import type { FeedSheetLevel, Spot } from "@shared/app/types";
import { withActionHaptics } from "@shared/features/map/actionHaptics";
import { useMapSession } from "@shared/features/map/session/useMapSession";
import { useAccountRestrictionDialog } from "@shared/features/moderation/useAccountRestrictionDialog";
import { useWebPush } from "../../notifications/useWebPush";
import { useLegalGate } from "@shared/features/map/legal/useLegalGate";
import { useNotificationInbox } from "@shared/features/map/notifications/useNotificationInbox";
import { useSpotViewTracker } from "@shared/features/spots/useSpotViewTracker";
import { areSpotListsEqual } from "@shared/features/spots/spotList";
import { normalizeSpotList } from "@shared/features/spots/storage";

import { API_URL, MAP_PROVIDERS, spotDeepLinkFor } from "../../../lib/config";
import { FEED_LEVELS, settleSheetLevel, type FeedLevel } from "@shared/features/map/feed/sheetStops";
import type { MapCoverage } from "@shared/features/map/feed/mapSpotStore";
import { composerSheetStops } from "@shared/features/spots/composerSheetStops";

import { playHaptic } from "../../../lib/haptics";
import { playActionHaptic } from "../actionHaptic";
import { FEED_PEEK_HEIGHT, readBottomInset } from "./feedSheetHeight";
import type { MapState } from "./useMapState";
import { Alert } from "../../../ui/AlertHost";

const BOTTOM_UI_INSET = 10;
const TOP_UI_INSET = 0;

const useWindowHeight = () => {
  const read = () => ({ height: window.innerHeight, bottomInset: readBottomInset() });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const onResize = () => setSize(read());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
};

// Port of useMapScreenController1: auth gates
// and feed sheet snapping (CSS transitions replace reanimated springs).
export function useCoreController(s: MapState) {
  const { height: windowHeight, bottomInset } = useWindowHeight();
  const { onRequireAuth, onStartSignIn, setSnack, t } = s;
  // Signing in from an open post comes back to that post.
  const returnTo = s.selected ? spotDeepLinkFor(s.selected.id) : undefined;
  const requireAuthHere = useMemo(
    () => onRequireAuth && ((reason: string) => onRequireAuth(reason, returnTo)),
    [onRequireAuth, returnTo],
  );
  const showAccountRestriction = useAccountRestrictionDialog({
    language: s.language,
    alert: (title, message, buttons) => Alert.alert(title, message, buttons),
    openUrl: (url) => window.location.assign(url),
  });
  const session = useMapSession({
    apiUrl: API_URL,
    demo: s.demo,
    guest: s.guest,
    getToken: s.auth?.getToken,
    capture: s.analytics.capture,
    onRequireAuth: requireAuthHere,
    onAccountRestricted: showAccountRestriction,
    setSnack,
    signInRequiredMessage: t.signInRequired,
  });
  const { readOnlyGuest, requireAuth } = session;
  const track = useMemo(() => withActionHaptics(session.track, playActionHaptic), [session.track]);
  const startSignIn = useCallback(() => {
    if (onStartSignIn) onStartSignIn(returnTo);
    else requireAuth("top_bar");
  }, [onStartSignIn, requireAuth, returnTo]);
  const legalGate = useLegalGate({
    analytics: s.analytics,
    api: session.api,
    currentUserId: s.currentUserId,
    demo: s.demo,
    language: s.language,
    onSignInAvatarCopied: s.setProfileAvatarUrl,
    profileName: s.profileName,
    readOnlyGuest,
    requireAuth,
    setSnack,
    signInImageUrl: s.signInImageUrl,
    t,
  });
  const notificationInbox = useNotificationInbox({
    api: session.api,
    currentUserId: s.currentUserId,
    demo: s.demo,
    readOnlyGuest,
    followingIds: s.followingIds,
    spots: s.spots,
    requireAuth,
    track,
    setSnack,
    refreshFailedMessage: t.notificationsRefreshFailed,
    includeMentions: true,
    includeOperator: false,
  });
  useWebPush({
    api: session.api,
    userId: s.currentUserId,
    demo: s.demo,
    language: s.language,
    openNotifications: notificationInbox.openNotifications,
    markNotificationsRead: notificationInbox.markNotificationsRead,
  });
  const spotViews = useSpotViewTracker({
    api: session.api,
    currentUserId: s.currentUserId,
    demo: s.demo,
    readOnlyGuest,
  });
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") spotViews.flushSpotViews();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [spotViews]);





  const selectedMapProvider =
    MAP_PROVIDERS.find((provider) => provider.id === s.mapProviderId) ?? MAP_PROVIDERS[0];

  const fullScreenOpen =
    s.composer ||
    !!s.selected ||
    !!s.replying ||
    s.settingsOpen ||
    s.profileOpen ||
    notificationInbox.notificationsOpen ||
    legalGate.legalOpen ||
    legalGate.legalGateOpen ||
    s.onboardingOpen;

  const searchFullscreenOpen = !fullScreenOpen && s.searchExpanded;

  const feedSnapPoints = useMemo(
    () =>
      ({
        peek: Math.min(windowHeight, FEED_PEEK_HEIGHT + bottomInset),
        full: windowHeight,
      }) satisfies Record<FeedLevel, number>,
    [bottomInset, windowHeight],
  );

  const composerSnapPoints = useMemo(
    () => composerSheetStops(windowHeight, bottomInset),
    [bottomInset, windowHeight],
  );

  const { resetSpotDraft, setFeedSheetLevel } = s;
  const resetComposerDraft = useCallback(() => {
    resetSpotDraft();
    setSnack("");
  }, [resetSpotDraft, setSnack]);

  const showFeedLevel = useCallback(
    (level: FeedLevel) => {
      setFeedSheetLevel((previous) => {
        if (previous !== level) {
          playHaptic("sheetStop");
          track("feed_sheet_changed", { from: previous, to: level });
        }
        return level;
      });
    },
    [setFeedSheetLevel, track],
  );

  const settleFeedSheet = useCallback(
    (height: number, velocityY: number) =>
      showFeedLevel(settleSheetLevel(height, velocityY, feedSnapPoints, FEED_LEVELS)),
    [feedSnapPoints, showFeedLevel],
  );

  // The shared flows move the app's sheet as panels open and close. Here the
  // panels cover the feed, so it stays in the state the reader left it in.
  const snapFeedSheet = useCallback((_level: FeedSheetLevel) => undefined, []);

  const { spots, spotsRef, remoteHubs, remoteHubsRef, writeSpotCache, setSpots, ingestSpots, pruneMapSpots } = s;
  useEffect(() => {
    spotsRef.current = spots;
  }, [spots, spotsRef]);
  useEffect(() => {
    remoteHubsRef.current = remoteHubs;
  }, [remoteHubs, remoteHubsRef]);

  // `coverage`: what a loaded page proves about the place it was asked for,
  // so the map can drop the posts it shows as gone.
  const applySpotList = useCallback(
    (items: Spot[], options?: { cache?: boolean; coverage?: MapCoverage }) => {
      const next = normalizeSpotList(items);
      if (options?.cache) void writeSpotCache(next);
      if (!areSpotListsEqual(spotsRef.current, next)) spotsRef.current = next;
      ingestSpots(next, options?.coverage ?? null);
      return next;
    },
    [ingestSpots, spotsRef, writeSpotCache],
  );

  useEffect(() => {
    const pruneExpiredSpots = () => {
      pruneMapSpots();
      const next = normalizeSpotList(spotsRef.current);
      if (areSpotListsEqual(spotsRef.current, next)) return;
      spotsRef.current = next;
      setSpots(next);
      void writeSpotCache(next);
    };
    pruneExpiredSpots();
    const timer = setInterval(pruneExpiredSpots, 60000);
    return () => clearInterval(timer);
  }, [pruneMapSpots, setSpots, spotsRef, writeSpotCache]);

  useEffect(() => {
    track("screen_map_opened", { language: s.language, theme_mode: s.themeMode });
  }, []);


  return {
    ...session,
    ...legalGate,
    ...notificationInbox,
    ...spotViews,
    applySpotList,
    bottomUiInset: BOTTOM_UI_INSET,
    composerSnapPoints,
    // From the stops of this render: a turned phone places the sheet on the
    // new height at once, not one render later from the old one.
    feedHeight: feedSnapPoints[s.feedSheetLevel],
    feedSnapPoints,
    fullScreenOpen,
    resetComposerDraft,
    searchFullscreenOpen,
    selectedMapProvider,
    settleFeedSheet,
    showFeedLevel,
    snapFeedSheet,
    startSignIn,
    topUiInset: TOP_UI_INSET,
    // Over the session's own: every controller tracks through the haptics.
    track,
    windowHeight,
  };
}

export type CoreCtx = MapState & ReturnType<typeof useCoreController>;
