import { useAuth, useClerk, useUser } from "@clerk/expo";
import { useQueryClient } from "@tanstack/react-query";
import type { CameraRef, MapRef } from "@maplibre/maplibre-react-native";
import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { Share, useColorScheme } from "react-native";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { ThemeModeContext } from "../../app/theme";
import { COPY } from "../../i18n/copy";
import type { MemberSnapshot } from "../auth/lastAuthState";
import { SHELL_COPY } from "../../i18n/shellCopy";
import { rememberSignInReturn } from "../auth/signInReturn";
import { useAnalytics } from "../../lib/analytics";
import { INITIAL_MAP_ZOOM, MAP_PROVIDERS } from "../../lib/config";
import { reportReasonChoice } from "../moderation/reportReasonChoice";
import { Alert } from "../../ui";
import { useFirstRunOnboarding } from "../onboarding/useFirstRunOnboarding";
import { MAP_SCREEN_STATICS } from "./screen/mapScreenStatics";
import { useMapScreenAccount } from "./screen/useMapScreenAccount";
import { useMapScreenState } from "./screen/useMapScreenState";
import { withExtras } from "./screen/withExtras";
import { cameraAboveComposer, placingWithForm } from "./slots/ComposerSlotPlacing";
import { useComposerSlot, type ComposerSlotInput } from "./slots/ComposerSlotState";
import { MapScreenView, type MapScreenViewContext } from "./view/MapScreenView";
import { useComposerFlow, type ComposerFlowInput } from "./composer/useComposerFlow";
import { useComposerDraftMemory, type ComposerDraftMemoryInput } from "./composer/useComposerDraftMemory";
import { useSpotRemoval, type SpotRemovalInput } from "./composer/useSpotRemoval";
import { usePlaceSearch, type PlaceSearchInput } from "./search/usePlaceSearch";
import { useMapPress, type MapPressInput } from "./spotDetail/useMapPress";
import { useSpotDetail, type SpotDetailInput } from "./spotDetail/useSpotDetail";
import { useMapSearchSelection, type MapSearchSelectionInput } from "./search/useMapSearchSelection";
import { useSearchListReturn, type SearchListReturnInput } from "./search/useSearchListReturn";
import { useMapLayerBack, type MapLayerBackInput } from "./navigation/useMapLayerBack";
import { useMapPanelStack, type MapPanelStackInput } from "./navigation/useMapPanelStack";
import { useReplies, type RepliesInput } from "./replies/useReplies";
import { useMessages, type MessagesInput } from "../messages/useMessages";
import { usePublishSpot, type PublishSpotInput } from "./composer/usePublishSpot";
import { feedHeaderText, selectedAuthorText } from "./feed/feedHeader";
import { useProfilePanels } from "../profile/useProfilePanels";
import { useResolvedMapStyle } from "./useResolvedMapStyle";
import { useSpotEditor, type SpotEditorContext } from "../spots/useSpotEditor";
import { useFeedbackForm, type FeedbackFormInput } from "../moderation/useFeedbackForm";
import { showFeedbackThanks } from "../moderation/FeedbackThanks";
import { resolveMapThemeTone } from "./mapTheme";
import { flyToSpot } from "./spotFocus";
import { profileImagePicker } from "./profile/pickProfileImageNative";
import { useAppToast } from "../../app/AppOverlays";
import { MAP_COPY } from "./mapCopy";
import { useProfileActions, type ProfileActionsInput } from "./profile/useProfileActions";
import { useProfileState } from "./profile/useProfileState";
import { useGuestProfiles } from "../profile/useGuestProfiles";
import { useAccountActions, type AccountActionsInput } from "./account/useAccountActions";
import { useFeedHubs } from "./feed/useFeedHubs";
import { useSpotReactions, type SpotReactionsInput } from "./feed/useSpotReactions";
import { useFeedNavigation, type FeedNavigationInput } from "./feed/useFeedNavigation";
import { useSpotPresentation, type SpotPresentationInput } from "./feed/useSpotPresentation";
import { useMapSearchSuggestions } from "./search/useMapSearchSuggestions";
import { createSpotFormatters } from "./spotFormatters";
import { trackedPreferenceActions, useMapPreferences } from "./settings/useMapPreferences";
import { useSettingsPage } from "./settings/useSettingsPage";
import { useNotificationInbox } from "./notifications/useNotificationInbox";
import { useAppIconBadge } from "../notifications/useAppIconBadge";
import { useFeedSheet } from "./feed/useFeedSheet";
import { useSpotViewTracker } from "../spots/useSpotViewTracker";
import { useSpotList } from "./feed/useSpotList";
import { isFullScreenOpen } from "./navigation/fullScreenOpen";
import { useMapLocation } from "./location/useMapLocation";
import { useLocateCamera } from "./view/useLocateCamera";
import { useFeedCardMarks } from "./view/useFeedCardMarks";
import { useMapGroupOpen } from "./view/useMapGroupOpen";
import { useMapCountry } from "./view/useMapCountry";
import { useDraftHubName } from "./view/useDraftHubName";
import { useComposerExitCamera } from "./view/useComposerExitCamera";
import { useSpotFeed } from "./feed/useSpotFeed";
import { useSignedMediaRefresh } from "./feed/useSignedMediaRefresh";
import { setPostPreloader } from "../spots/postPreload";
import { APP_SIGHT } from "./feed/appSight";
import { useMapSpotCards } from "./feed/useMapSpotCards";
import { useMapSpotMetrics } from "./feed/useMapSpotStore";
import { useCalmFeed } from "./feed/useCalmFeed";
import { NOT_KEPT, type KeptListTag } from "./feed/feedLoad";
import { useRemoteHubs } from "./feed/useRemoteHubs";
import { useFollowingIds } from "./profile/useFollowingIds";
import { useShowPlaceOnMap } from "./useShowPlaceOnMap";
import { playHaptic } from "../../lib/haptics";
import { queryKeys } from "../../lib/query/queryKeys";
import { withActionHaptics } from "./actionHaptics";
import { pinLanding } from "./pinLanding";
import { useShowSpotOnMap, type ShowSpotOnMapInput } from "./postDetail/useShowSpotOnMap";
import { usePublishedLanding } from "./view/usePublishedLanding";
type MapScreenProps = {
  demo?: boolean;
  guest?: boolean;
  authPromptOpen?: boolean;
  onRequireAuth?: (reason: string, notice?: string) => void;
  onCloseAuthPrompt?: () => void;
  auth?: ReturnType<typeof useAuth>;
  clerk?: ReturnType<typeof useClerk>;
  clerkUser?: ReturnType<typeof useUser>["user"] | null;
  memberSnapshot?: MemberSnapshot | null;
};

const FEED_LOAD_FAILED = new Set([MAP_COPY.pl.feedLoadFailed, MAP_COPY.en.feedLoadFailed]);

export function MapScreen({ demo = false, guest = false, authPromptOpen = false, onRequireAuth, onCloseAuthPrompt, auth, clerk, clerkUser, memberSnapshot }: MapScreenProps) {
  const dark = useColorScheme() !== "light";
  const { width: windowWidth, height: windowHeight } = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const analytics = useAnalytics();
  const queryClient = useQueryClient();
  const { onboardingOpen } = useFirstRunOnboarding();
  const map = useRef<MapRef>(null);
  const camera = useRef<CameraRef>(null);
  const mapZoomRef = useRef<number | null>(INITIAL_MAP_ZOOM);
  const lastPublishAttemptRef = useRef(0);
  const lastReplyAttemptRef = useRef(0);
  const state = useMapScreenState();
  const { activeHubId, composer, center, draftCoordinate, editingSpot, feedFollowingOnly, placing, replying, resetSpotDraft, searchExpanded, searchQuery, searchedPlace, selected, setCenter, setComposer, setDraftCoordinate, setDraftPlaceName, setPlacing, setSearchExpanded, setSearchFocused, setSearchQuery, setSearchedPlace, setSettingsOpen, settingsOpen, spots } = state;
  const settingsPages = useSettingsPage(settingsOpen, setSettingsOpen);
  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selected?.id ?? null;
  const requireAuth = useMemo(
    () =>
      onRequireAuth &&
      ((reason: string, notice?: string) => {
        rememberSignInReturn(selectedIdRef.current);
        onRequireAuth(reason, notice);
      }),
    [onRequireAuth],
  );
  const profileState = useProfileState();
  const guestProfiles = useGuestProfiles();
  const showToast = useAppToast();
  // Shared hooks report with setSnack(text), as on the web; every text joins
  // the app's one toast queue. A failed refresh keeps the older list and the
  // stale note says so until a load works, so it needs no toast too
  // (webapp SnackbarHost.tsx).
  const setSnack = useCallback((message: string) => {
    if (message && !FEED_LOAD_FAILED.has(message)) showToast(message);
  }, [showToast]);
  const { profileAvatarUrl } = profileState;
  const { followingIds, setFollowingIds } = useFollowingIds(demo);
  const { themeMode, setThemeMode } = React.useContext(ThemeModeContext);
  const preferences = useMapPreferences({ dark, themeMode, setThemeMode, providers: MAP_PROVIDERS });
  const { hideOfficialPosts, language } = preferences;

  useEffect(() => {
    analytics.setContextProperties({
      language,
      mode: guest ? "guest" : demo ? "demo" : "authenticated",
      theme_mode: themeMode,
    });
  }, [analytics, demo, guest, language, themeMode]);

  const t = COPY[language];

  const showMapUnavailable = useCallback(() => setSnack(t.mapUnavailable), [t.mapUnavailable]);
  const selectedMapProvider = useMemo(() => MAP_PROVIDERS.find((provider) => provider.id === preferences.mapProviderId) ?? MAP_PROVIDERS[0], [preferences.mapProviderId]);
  const { handleMapLoadFailure, mapStyle, mapStyleKey } = useResolvedMapStyle(selectedMapProvider, showMapUnavailable, resolveMapThemeTone(themeMode, dark), language);
  const trimmedSearchQuery = searchQuery.trim();
  const effectiveUserAvatar = profileAvatarUrl || null;
  const spotFormatters = useMemo(() => createSpotFormatters(language), [language]);
  const keptListRef = useRef<KeptListTag>(NOT_KEPT);
  const account = useMapScreenAccount({ analytics, auth, clerkUser, memberSnapshot, demo, guest, hideOfficialPosts, isMapOnlySpot: state.isMapOnlySpot, keptList: keptListRef, language, onRequireAuth: requireAuth, onSignInAvatarCopied: profileState.setProfileAvatarUrl, setSnack, t });
  const { currentUserId, legalGate, readSpotCache, session, writeSpotCache } = account;
  const notificationInbox = useNotificationInbox({ api: session.api, currentUserId, demo, readOnlyGuest: session.readOnlyGuest, followingIds, spots, requireAuth: session.requireAuth, track: session.track, setSnack, refreshFailedMessage: t.notificationsRefreshFailed, includeMentions: true });
  const spotViews = useSpotViewTracker({ api: session.api, currentUserId, demo, readOnlyGuest: session.readOnlyGuest });
  const actionTrack = useMemo(() => withActionHaptics(session.track, playHaptic, pinLanding), [session.track]);
  // Release builds turn edge-to-edge off, so below Android 15 the window already
  // starts under the status bar and insets.top is 0. Adding the status bar height
  // again would push the search panel over the compass.
  const topUiInset = insets.top;
  const bottomUiInset = Math.max(insets.bottom, 10);
  const feedSheet = useFeedSheet({ bottomUiInset, topUiInset, track: actionTrack, windowHeight });
  const spotList = useSpotList({ ingestSpots: state.ingestSpots, pruneMapSpots: state.pruneMapSpots, setSpots: state.setSpots, spots, writeSpotCache });
  const fullScreenOpen = isFullScreenOpen({ authPromptOpen, composer: composer && !placing, legalGateOpen: legalGate.legalGateOpen, legalOpen: legalGate.legalOpen, notificationsOpen: notificationInbox.notificationsOpen, onboardingOpen, profileOpen: profileState.profileOpen, replying: !!replying, selected: !!selected, settingsOpen });
  useEffect(() => {
    actionTrack("screen_map_opened", { language, theme_mode: themeMode });
  }, []);
  const locateCamera = useLocateCamera({ camera, placing, composerDocked: composer && placing && !editingSpot, windowHeight, bottomUiInset });
  const location = useMapLocation({ camera: locateCamera, center, draftCoordinate, fullScreenOpen, language, mapZoomRef, placing, setCenter, setDraftCoordinate, setSearchedPlace, setSnack, track: actionTrack });
  const spotFeed = useSpotFeed({ activeHubId, api: session.api, applySpotList: spotList.applySpotList, currentUserId, demo, feedFollowingOnly, feedPosition: location.feedPosition, hideOfficialPosts, keptListRef, language, locationReady: location.locationReady, mapSpots: { keepMapSpotsFor: state.keepMapSpotsFor, ingestMapSpots: state.ingestMapSpots, ingestMapPoints: state.ingestMapPoints }, readOnlyGuest: session.readOnlyGuest, readSpotCache, setSnack, spotsRef: spotList.spotsRef, syncFeedAnchor: location.syncFeedAnchor });
  useSignedMediaRefresh({ demo, loadSpots: spotFeed.loadSpots, spots }, APP_SIGHT);
  useEffect(() => {
    setPostPreloader({ api: session.api, demo, readOnlyGuest: session.readOnlyGuest, screen: { width: windowWidth, height: windowHeight } });
    return () => setPostPreloader(null);
  }, [demo, session.api, session.readOnlyGuest, windowHeight, windowWidth]);
  const remoteHubs = useRemoteHubs({ api: session.api, demo, feedPosition: location.feedPosition, locationReady: location.locationReady, readOnlyGuest: session.readOnlyGuest });
  const placeFocus = useShowPlaceOnMap({ camera, noteLocationInteraction: location.noteLocationInteraction, placing, setCenter, setDraftCoordinate, setDraftPlaceName, setSearchExpanded, setSearchFocused, setSearchQuery, setSearchedPlace, track: actionTrack });
  const ctx: Record<string, any> = {
    ...session,
    track: actionTrack,
    ...profileState,
    ...guestProfiles,
    ...spotFormatters,
    ...legalGate,
    ...trackedPreferenceActions(preferences, session.track),
    ...notificationInbox,
    ...spotViews,
    ...feedSheet,
    ...spotList,
    ...location,
    ...spotFeed,
    ...remoteHubs,
    ...placeFocus,
    ...settingsPages,
    // Listed after the hooks above, so the screen's own values win as before.
    ...MAP_SCREEN_STATICS,
    ...state,
    fullScreenOpen, resetComposerDraft: resetSpotDraft, setSnack, selectedMapProvider, searchFullscreenOpen: !fullScreenOpen && searchExpanded,
    bottomUiInset,
    topUiInset,
    // Drawn over the list only, so a load under the map state renders nothing.
    feedRefreshing: spotFeed.feedRefreshing && feedSheet.feedSheetLevel !== "peek",
    noSpots: spots.length === 0,
    inFeedRow: (id: string) => ctx.displayedSpots.some((spot: { id: string }) => spot.id === id),
    analytics, authPromptOpen, camera, mapZoomRef, clerk, clerkUser, currentUserId, dark, demo,
    effectiveUserAvatar, followingIds, handleMapLoadFailure, hideOfficialPosts, language,
    lastPublishAttemptRef, lastReplyAttemptRef, map, mapStyle, mapStyleKey, onCloseAuthPrompt, onRequireAuth: requireAuth,
    onboardingOpen, setFollowingIds,
    scopedSpotCacheStoreKey: account.scopedSpotCacheStoreKey, t, themeMode,
    trimmedSearchQuery, userName: account.userName, windowHeight, writeSpotCache,
  };

  Object.assign(ctx, useFeedHubs({ activeHubId, demo, feedFollowingOnly, feedPosition: location.feedPosition, followingIds, readOnlyGuest: session.readOnlyGuest, remoteHubs: remoteHubs.remoteHubs, spots, t, userPosition: location.userPosition }));
  const mapMetrics = useMapSpotMetrics({ mapSpots: state.mapSpots, distanceKm: ctx.distanceKm });
  Object.assign(ctx, mapMetrics, useMapSpotCards({ api: session.api, readOnlyGuest: session.readOnlyGuest, ingestMapCards: state.ingestMapCards, dropMapSpots: state.dropMapSpots, makeSpotWithMetrics: ctx.makeSpotWithMetrics, mapSpotsById: mapMetrics.mapSpotsById }));
  Object.assign(ctx, useCalmFeed({ activeFeedArea: spotFeed.activeFeedArea, activeHubId, currentUserId, displayedSpots: ctx.displayedSpots, feedFollowingOnly, feedListArea: spotFeed.feedListArea, feedPreviewArea: spotFeed.feedPreviewArea, mapSpotsWithMetrics: mapMetrics.mapSpotsWithMetrics, preferences: { hideOfficialPosts }, readOnlyGuest: session.readOnlyGuest }));
  const composerExit = useComposerExitCamera({ camera: cameraAboveComposer(camera, windowHeight, bottomUiInset), mapCamera: camera, composer, resetComposerDraft: resetSpotDraft });
  Object.assign(
    ctx,
    usePlaceSearch(ctx as PlaceSearchInput),
    useComposerFlow(withExtras<ComposerFlowInput>(ctx, { alert: Alert.alert, camera: composerExit.camera, resetComposerDraft: composerExit.resetComposerDraft, setPlacing: placingWithForm(setPlacing, setComposer) })),
    useSpotRemoval(withExtras<SpotRemovalInput>(ctx, { alert: Alert.alert })),
  );
  const composerSlot = useComposerSlot(withExtras<ComposerSlotInput>(ctx, { bottomUiInset, composer, editingSpot, placing, setPlacing, windowHeight }));
  Object.assign(ctx, composerSlot);
  useComposerDraftMemory(ctx as ComposerDraftMemoryInput);
  useProfilePanels(ctx as Parameters<typeof useProfilePanels>[0]);
  const feedNavigation = useFeedNavigation(
    withExtras<FeedNavigationInput>(ctx, {
      flyToNotificationSpot: (spot) => {
        location.noteLocationInteraction();
        flyToSpot(camera, mapZoomRef, spot);
      },
    }),
  );
  Object.assign(ctx, feedNavigation, useSpotPresentation(withExtras<SpotPresentationInput>(ctx, { closeTopicHub: feedNavigation.closeTopicHub, openTopicHub: feedNavigation.openTopicHub })));
  Object.assign(ctx, useProfileActions(withExtras<ProfileActionsInput>(ctx, { pickProfileImageAsset: profileImagePicker({ language, notify: showToast }) })));
  Object.assign(ctx, useMapSearchSuggestions(ctx as Parameters<typeof useMapSearchSuggestions>[0]));
  Object.assign(ctx, useAccountActions(withExtras<AccountActionsInput>(ctx, { alert: Alert.alert, openChoice: reportReasonChoice(t.cancel), deliverExport: async (json) => { const shared = await Share.share({ message: json, title: "bespotted-export.json" }); return shared.action === Share.dismissedAction ? null : t.exportReady; } })));
  Object.assign(ctx, useSpotReactions(ctx as SpotReactionsInput));
  Object.assign(ctx, useFeedbackForm(withExtras<FeedbackFormInput>(ctx, { thanks: showFeedbackThanks })));
  Object.assign(ctx, useSpotDetail(ctx as SpotDetailInput));
  Object.assign(ctx, useMapPress(ctx as MapPressInput));
  Object.assign(ctx, useReplies(withExtras<RepliesInput>(ctx, { alert: Alert.alert, dismissSpotDetail: ctx.closeSpotDetail })));
  const messages = useMessages(withExtras<MessagesInput>(ctx, { alert: Alert.alert }));
  useAppIconBadge({ signedIn: !!currentUserId && !session.readOnlyGuest, unreadNotifications: notificationInbox.unreadNotificationsCount, unreadMessages: messages.messagesBadge });
  // The messages layer covers the map like every other full-screen sheet.
  Object.assign(ctx, messages, { fullScreenOpen: ctx.fullScreenOpen || messages.messagesOpen });
  const { feedSheetLevel, snapFeedSheet } = feedSheet;
  Object.assign(
    ctx,
    useFeedCardMarks(),
    useMapGroupOpen({ activeFeedArea: spotFeed.activeFeedArea, activeHubId, closeSpotDetail: ctx.closeSpotDetail, feedFollowingOnly, feedSheetLevel, mapSpotsById: mapMetrics.mapSpotsById, selected, snapFeedSheet }),
    useMapCountry({ api: session.api, camera, demo, readOnlyGuest: session.readOnlyGuest, activeHubId, feedFollowingOnly, hideOfficialPosts, feedSheetLevel, mapPostsReady: spotFeed.mapPostsReady, ingestCityPoints: state.ingestCityPoints, snapFeedSheet }),
    useDraftHubName({ api: session.api, draftCoordinate, placing }),
  );
  Object.assign(ctx, useMapSearchSelection(ctx as MapSearchSelectionInput));
  Object.assign(ctx, useSearchListReturn(ctx as SearchListReturnInput));
  useMapPanelStack(ctx as MapPanelStackInput);
  Object.assign(ctx, useMapLayerBack(ctx as MapLayerBackInput));
  const showPublished = usePublishedLanding(useShowSpotOnMap(ctx as ShowSpotOnMapInput));
  Object.assign(
    ctx,
    usePublishSpot(withExtras<PublishSpotInput>(ctx, { onPictureProgress: composerSlot.photoRow.onProgress, onScheduled: () => void queryClient.invalidateQueries({ queryKey: queryKeys.scheduledSpots(currentUserId) }), showPublished })),
    selectedAuthorText(selected),
    feedHeaderText({
      activeHub: ctx.activeHub,
      areaTitle: SHELL_COPY[language].feedAreaTitle,
      feedFollowingOnly,
      followingFeed: t.followingFeed,
      followingFeedSubtitle: t.followingFeedSubtitle,
      inArea: !!spotFeed.activeFeedArea,
    }),
  );
  useSpotEditor(ctx as SpotEditorContext);

  return <MapScreenView ctx={ctx as unknown as MapScreenViewContext} />;
}
