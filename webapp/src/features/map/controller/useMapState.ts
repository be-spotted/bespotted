import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import type {
  HubSummary,
  PlaceSearchSuggestion,
  Reply,
  Spot,
  SpotWithMetrics,
} from "@shared/app/types";
import { COPY } from "@shared/i18n/copy";
import { useSpotDraft } from "@shared/features/spots/useSpotDraft";
import { useProfileState } from "@shared/features/map/profile/useProfileState";
import { resolveMapThemeTone } from "@shared/features/map/mapTheme";
import { shareable } from "@shared/features/map/location/locationPosition";
import { useMapPreferences } from "@shared/features/map/settings/useMapPreferences";
import {
  readSpotCache as readStoredSpotCache,
  spotCacheScopeFor,
  spotCacheStoreKey,
  writeSpotCache as writeStoredSpotCache,
} from "@shared/features/spots/storage";
import { useFirstRunOnboarding } from "../../onboarding/useFirstRunOnboarding";
import { bootFix } from "../bootLocation";
import { createSheetMotion } from "../sheetMotion";

import { ThemeModeContext, useSystemDark } from "../../../app/theme";
import { useAnalytics } from "../../../lib/analytics";
import { DEFAULT_SPOT_TTL_HOURS, INITIAL_CENTER, MAP_PROVIDERS, NEARBY_HUB_ID } from "../../../lib/config";
import { useIsWide } from "../../../ui/useIsWide";
import type { FeedArea } from "@shared/features/map/feed/feedArea";
import { NOT_KEPT, type KeptListTag } from "@shared/features/map/feed/feedLoad";
import type { FeedLevel } from "@shared/features/map/feed/sheetStops";
import type { MapControls } from "../MapLayerSection";
import type { MapPlaceHubs } from "../usePlaceHubs";
import { openingFeedArea } from "../startCameraStore";
import { useMapSpotStore } from "@shared/features/map/feed/useMapSpotStore";

// Kept here, not in usePlaceHubs: that file loads MapLibre, which the first bundle must not.
const NO_MAP_PLACE_HUBS: MapPlaceHubs = { hubs: [], places: [], area: null };

export type SettingsPage = "main" | "privacy";

export type WebClerkUser = {
  id: string;
  fullName: string | null;
  firstName: string | null;
  imageUrl: string;
  hasImage: boolean;
  delete: () => Promise<unknown>;
};

export type MapScreenProps = {
  demo?: boolean;
  guest?: boolean;
  authPromptOpen?: boolean;
  onRequireAuth?: (reason: string, returnTo?: string) => void;
  onCloseAuthPrompt?: () => void;
  onStartSignIn?: (returnTo?: string) => void;
  auth?: {
    getToken: (options?: { skipCache?: boolean }) => Promise<string | null>;
    userId?: string | null;
  };
  clerk?: { signOut: () => Promise<unknown> };
  clerkUser?: WebClerkUser | null;
};

export function useMapState(props: MapScreenProps) {
  const { demo = false, guest = false, auth, clerkUser } = props;
  const analytics = useAnalytics();
  const { themeMode, setThemeMode } = useContext(ThemeModeContext);
  const dark = useSystemDark();
  const wide = useIsWide();
  const onboarding = useFirstRunOnboarding();
  const draftState = useSpotDraft(INITIAL_CENTER, DEFAULT_SPOT_TTL_HOURS);

  const mapRef = useRef<MapControls | null>(null);
  const paginationCursorRef = useRef<string | null>(null);
  const lastPublishAttemptRef = useRef(0);
  const lastReplyAttemptRef = useRef(0);
  const spotsRef = useRef<Spot[]>([]);
  const remoteHubsRef = useRef<HubSummary[]>([]);

  // The map's center when it last came to rest, read when needed (locate,
  // search, placing): as state it would render the whole screen after every move.
  const centerRef = useRef<[number, number]>(INITIAL_CENTER);
  const center = useCallback(() => centerRef.current, []);
  const setCenter = useCallback((next: [number, number]) => {
    centerRef.current = next;
  }, []);
  const spotStore = useMapSpotStore();
  const { spots, setSpots, isMapOnlySpot } = spotStore;
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreSpots, setHasMoreSpots] = useState(true);
  const [composer, setComposer] = useState(false);
  const [activeHubId, setActiveHubId] = useState(NEARBY_HUB_ID);
  const [remoteHubs, setRemoteHubs] = useState<HubSummary[]>([]);
  const [hubsLoading, setHubsLoading] = useState(false);
  const [feedFollowingOnly, setFeedFollowingOnly] = useState(false);
  const [feedSheetLevel, setFeedSheetLevel] = useState<FeedLevel>("peek");
  const [feedMotion] = useState(createSheetMotion);
  const [snack, setSnack] = useState("");
  const [selected, setSelected] = useState<SpotWithMetrics | null>(null);
  const [editingSpot, setEditingSpot] = useState<SpotWithMetrics | null>(null);
  // The web has no separate placing step: a new post's pin stays movable for
  // as long as its composer is open.
  const placing = composer && !editingSpot;
  const [replying, setReplying] = useState<SpotWithMetrics | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [replyBody, setReplyBody] = useState("");
  const [replyTarget, setReplyTarget] = useState<Reply | null>(null);
  const [userFix, setUserFix] = useState<{
    position: [number, number];
    exact: boolean;
  } | null>(() => {
    const fix = bootFix();
    return fix ? { position: fix, exact: false } : null;
  });
  const userPosition = userFix?.position ?? null;
  const sharedPosition = useMemo(
    () => (userFix ? shareable(userFix.position, userFix.exact) : null),
    [userFix],
  );
  const [locationCentered, setLocationCentered] = useState(false);
  const [feedArea, setFeedArea] = useState<FeedArea | null>(openingFeedArea);
  // A place search flies the map itself; the feed follows that move as well.
  const feedFollowsNextMoveRef = useRef(false);
  const keptListRef = useRef<KeptListTag>(NOT_KEPT);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchedPlace, setSearchedPlace] = useState<[number, number] | null>(null);
  const [placeSuggestions, setPlaceSuggestions] = useState<PlaceSearchSuggestion[]>([]);
  const [placeSuggestionsQuery, setPlaceSuggestionsQuery] = useState("");
  const [searchSuggestionsLoading, setSearchSuggestionsLoading] = useState(false);
  const [mapPlaceHubs, setMapPlaceHubs] = useState<MapPlaceHubs>(NO_MAP_PLACE_HUBS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const profileState = useProfileState();
  const { profileAvatarUrl, profileAvatarSmallUrl } = profileState;
  const [settingsPage, setSettingsPage] = useState<SettingsPage>("main");
  const [followingIds, setFollowingIds] = useState<Set<string>>(() => new Set());
  const preferences = useMapPreferences({ dark, themeMode, setThemeMode, providers: MAP_PROVIDERS });
  const { language, mapProviderId } = preferences;

  const t = COPY[language];
  useEffect(() => {
    analytics.setContextProperties({
      language,
      mode: demo ? "demo" : guest ? "guest" : "authenticated",
      theme_mode: themeMode,
    });
  }, [analytics, demo, guest, language, themeMode]);
  const trimmedSearchQuery = searchQuery.trim();
  const profileName = demo ? null : (clerkUser?.fullName ?? clerkUser?.firstName ?? null);
  const userName = profileName ?? t.me;
  const signInImageUrl = demo || !clerkUser?.hasImage ? null : clerkUser.imageUrl;
  const effectiveUserAvatar = profileAvatarUrl || null;
  // For drawing the own avatar at row size; effectiveUserAvatar stays the original.
  const effectiveUserAvatarSmall = profileAvatarSmallUrl || effectiveUserAvatar;
  const currentUserId = demo ? "demo-user" : (clerkUser?.id ?? "");
  const cacheUserId = auth?.userId ?? currentUserId;
  const spotCacheScope = spotCacheScopeFor(demo ? "demo" : guest ? "guest" : `user:${cacheUserId}`, preferences.hideOfficialPosts);
  const scopedSpotCacheStoreKey = spotCacheStoreKey(spotCacheScope);
  const mapThemeTone = resolveMapThemeTone(themeMode, dark);
  const { readSpotCache, writeSpotCache } = useMemo(
    () => ({
      readSpotCache: () => readStoredSpotCache(spotCacheScope),
      // Saved under what the list on screen is the list of (feedLoad.ts).
      writeSpotCache: async (items: Spot[]) => {
        const shown = keptListRef.current;
        if (!shown.keep) return;
        const own = items.filter((spot) => !isMapOnlySpot(spot.id));
        await writeStoredSpotCache(own, spotCacheScope, shown.area);
      },
    }),
    [isMapOnlySpot, spotCacheScope],
  );

  return {
    ...props,
    ...spotStore,
    ...draftState,
    ...onboarding,
    demo,
    guest,
    analytics,
    themeMode,
    setThemeMode,
    dark,
    wide,
    mapRef,
    paginationCursorRef,
    lastPublishAttemptRef,
    lastReplyAttemptRef,
    spotsRef,
    remoteHubsRef,
    center, setCenter,
    spots, setSpots,
    loading, setLoading,
    loadingMore, setLoadingMore,
    hasMoreSpots, setHasMoreSpots,
    composer, setComposer,
    placing,
    activeHubId, setActiveHubId,
    remoteHubs, setRemoteHubs,
    hubsLoading, setHubsLoading,
    feedFollowingOnly, setFeedFollowingOnly,
    feedSheetLevel, setFeedSheetLevel,
    feedMotion,
    snack, setSnack,
    selected, setSelected,
    editingSpot, setEditingSpot,
    replying, setReplying,
    replies, setReplies,
    replyBody, setReplyBody,
    replyTarget, setReplyTarget,
    userPosition, sharedPosition, setUserFix,
    locationCentered, setLocationCentered,
    feedArea, setFeedArea,
    feedFollowsNextMoveRef,
    searchQuery, setSearchQuery,
    searchFocused, setSearchFocused,
    searchExpanded, setSearchExpanded,
    searching, setSearching,
    searchedPlace, setSearchedPlace,
    placeSuggestions, setPlaceSuggestions,
    placeSuggestionsQuery, setPlaceSuggestionsQuery,
    searchSuggestionsLoading, setSearchSuggestionsLoading,
    mapPlaceHubs, setMapPlaceHubs,
    settingsOpen, setSettingsOpen,
    settingsPage, setSettingsPage,
    followingIds, setFollowingIds,
    preferences,
    ...profileState,
    language,
    mapProviderId,
    t,
    trimmedSearchQuery,
    userName,
    profileName,
    signInImageUrl,
    effectiveUserAvatar,
    effectiveUserAvatarSmall,
    currentUserId,
    scopedSpotCacheStoreKey,
    mapThemeTone,
    keptListRef,
    readSpotCache,
    writeSpotCache,
  };
}

export type MapState = ReturnType<typeof useMapState>;
