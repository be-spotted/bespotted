import React, { useCallback, useLayoutEffect, useRef } from "react";

import type {
  AppLanguage,
  ProfileTab,
  Spot,
  SpotWithMetrics,
  UserProfile,
  UserSummary,
} from "../../app/types";
import { COPY } from "../../i18n/copy";
import { fallbackProfileHandle } from "../../lib/text";
import { ApiRequestError } from "../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../lib/api/client";
import {
  PROFILE_PAGE_SIZE,
  createProfilePaginationState,
  cursorForProfilePage,
  mergeProfilePage,
  type ProfilePaginationState,
} from "./profilePagination";

type AppCopy = (typeof COPY)[AppLanguage];

const FOLLOW_BACK_LIMIT = 100;
type StateSetter<T> = React.Dispatch<React.SetStateAction<T>>;
type MutableRef<T> = { current: T };

type ProfileContentOptions = {
  api: BespottedApi;
  currentUserId: string;
  demo: boolean;
  effectiveUserAvatar: string | null | undefined;
  effectiveProfileBio: string;
  effectiveProfileDisplayName: string;
  effectiveProfileHandle: string;
  effectiveProfileStatus: string;
  effectiveUserCover: string | null | undefined;
  followingIds: Set<string>;
  makeSpotWithMetrics: (spot: Spot) => SpotWithMetrics;
  normalizeSpotList: (
    spots: Spot[],
    options?: { includeExpired?: boolean },
  ) => Spot[];
  profileContentLoading: boolean;
  profileContentRequestRef: MutableRef<number>;
  profileLoadMoreInFlightRef: MutableRef<boolean>;
  profileLoadingMore: boolean;
  profileOpen: boolean;
  profilePagination: ProfilePaginationState;
  profilePaginationProfileIdRef: MutableRef<string | null>;
  profilePaginationRef: MutableRef<ProfilePaginationState>;
  profileTab: ProfileTab;
  readOnlyGuest: boolean;
  // A guest reads a profile's public posts and lists (the web). Without it a
  // guest gets none, as on the mobile app.
  guestProfiles?: boolean;
  // The public profile routes are missing (401 or 404): an older backend.
  onGuestProfilesMissing?: () => void;
  setProfileContentLoading: StateSetter<boolean>;
  setProfileLoadingMore: StateSetter<boolean>;
  setProfilePagination: StateSetter<ProfilePaginationState>;
  setProfilePeople: StateSetter<UserSummary[]>;
  setProfileSpots: StateSetter<SpotWithMetrics[]>;
  setSnack: (message: string) => void;
  profileFromCacheMessage: string;
  spotsWithMetrics: SpotWithMetrics[];
  t: AppCopy;
  userName: string;
  viewingProfile: UserProfile | null;
};

export function useProfileContent(options: ProfileContentOptions) {
  const {
    api,
    currentUserId,
    demo,
    effectiveUserAvatar,
    effectiveProfileBio,
    effectiveProfileDisplayName,
    effectiveProfileHandle,
    effectiveProfileStatus,
    effectiveUserCover,
    followingIds,
    makeSpotWithMetrics,
    normalizeSpotList,
    profileContentLoading,
    profileContentRequestRef,
    profileLoadMoreInFlightRef,
    profileLoadingMore,
    profileOpen,
    profilePagination,
    profilePaginationProfileIdRef,
    profilePaginationRef,
    profileTab,
    readOnlyGuest,
    guestProfiles = false,
    onGuestProfilesMissing,
    setProfileContentLoading,
    setProfileLoadingMore,
    setProfilePagination,
    setProfilePeople,
    setProfileSpots,
    setSnack,
    profileFromCacheMessage,
    spotsWithMetrics,
    t,
    userName,
    viewingProfile,
  } = options;

  const localProfileFor = useCallback(
    (userId: string): UserProfile => {
      const authored = spotsWithMetrics.filter(
        (item) => item.authorId === userId,
      );
      const first = authored[0];
      const mine = userId === currentUserId || userId === "demo-user";
      const isFollowing = followingIds.has(userId);
      return {
        id: userId,
        handle:
          mine && effectiveProfileHandle
            ? effectiveProfileHandle
            : fallbackProfileHandle(userId),
        displayName:
          mine && effectiveProfileDisplayName
            ? effectiveProfileDisplayName
            : mine
              ? userName
              : (first?.authorName ?? userId),
        status: mine ? effectiveProfileStatus : "",
        bio: mine ? effectiveProfileBio || t.profileLocalBio : t.profileDemoBio,
        avatarUrl: mine ? effectiveUserAvatar : (first?.authorAvatar ?? null),
        avatarSmallUrl: mine ? null : (first?.authorAvatarSmallUrl ?? null),
        coverUrl: mine ? effectiveUserCover : null,
        mine,
        spotsCount: authored.length,
        followersCount: mine ? 0 : isFollowing ? 1 : 0,
        followingCount: mine ? followingIds.size : 0,
        isFollowing,
        followsYou: false,
        isBlocked: false,
        ...(mine || demo ? {} : { partial: true }),
      };
    },
    [
      currentUserId,
      demo,
      effectiveUserAvatar,
      effectiveProfileBio,
      effectiveProfileDisplayName,
      effectiveProfileHandle,
      effectiveProfileStatus,
      effectiveUserCover,
      followingIds,
      spotsWithMetrics,
      t,
      userName,
    ],
  );

  const updatePagination = useCallback(
    (tab: ProfileTab, cursor: string | null, hasMore: boolean) => {
      const next = {
        ...profilePaginationRef.current,
        [tab]: { cursor, hasMore },
      };
      profilePaginationRef.current = next;
      setProfilePagination(next);
    },
    [profilePaginationRef, setProfilePagination],
  );

  const loadProfileContent = useCallback(
    async (profile: UserProfile, tab: ProfileTab, append = false) => {
      if (profilePaginationProfileIdRef.current !== profile.id) {
        const reset = createProfilePaginationState();
        profilePaginationProfileIdRef.current = profile.id;
        profilePaginationRef.current = reset;
        setProfilePagination(reset);
        setProfileSpots([]);
        setProfilePeople([]);
      }

      if (append) {
        if (
          profileLoadMoreInFlightRef.current ||
          !profilePaginationRef.current[tab].hasMore
        ) {
          return;
        }
        profileLoadMoreInFlightRef.current = true;
        setProfileLoadingMore(true);
      } else {
        profileContentRequestRef.current += 1;
        profileLoadMoreInFlightRef.current = false;
        setProfileLoadingMore(false);
        updatePagination(tab, null, true);
        setProfileContentLoading(true);
      }

      const requestId = profileContentRequestRef.current;
      const cursor = append ? profilePaginationRef.current[tab].cursor : null;
      const requestIsCurrent = () =>
        requestId === profileContentRequestRef.current &&
        profilePaginationProfileIdRef.current === profile.id;
      const applyLocalContent = (includeLocalFollows: boolean) => {
        if (tab === "spots") {
          setProfileSpots(
            spotsWithMetrics.filter((item) => item.authorId === profile.id),
          );
          setProfilePeople([]);
          return;
        }
        const people =
          includeLocalFollows && tab === "following" && profile.mine
            ? Array.from(followingIds)
                .map(localProfileFor)
                .filter((item) => !item.mine)
            : [];
        setProfilePeople(people);
        setProfileSpots([]);
      };

      try {
        if (demo) {
          applyLocalContent(true);
          updatePagination(tab, null, false);
          return;
        }

        if (readOnlyGuest && !guestProfiles) {
          setProfileSpots([]);
          setProfilePeople([]);
          updatePagination(tab, null, false);
          return;
        }

        const page = { cursor, limit: PROFILE_PAGE_SIZE };
        const audience = { guest: readOnlyGuest };
        if (tab === "spots") {
          const rawPage = await api.users.spotsPage(profile.id, page, audience);
          if (!requestIsCurrent()) return;
          const loaded = normalizeSpotList(rawPage, {
            includeExpired: profile.mine,
          }).map(makeSpotWithMetrics);
          setProfileSpots((previous) =>
            append ? mergeProfilePage(previous, loaded) : loaded,
          );
          setProfilePeople([]);
          const nextCursor = cursorForProfilePage(tab, rawPage);
          updatePagination(
            tab,
            nextCursor,
            rawPage.length === PROFILE_PAGE_SIZE && !!nextCursor,
          );
        } else {
          const [rawPage, followBack] = await Promise.all([
            api.users.peoplePage(profile.id, tab, page, audience),
            tab === "friends" && profile.mine && !append
              ? api.users.followBack(FOLLOW_BACK_LIMIT).catch(() => [])
              : Promise.resolve([]),
          ]);
          if (!requestIsCurrent()) return;
          setProfilePeople((previous) =>
            append ? mergeProfilePage(previous, rawPage) : [...followBack, ...rawPage],
          );
          setProfileSpots([]);
          const nextCursor = cursorForProfilePage(tab, rawPage);
          updatePagination(
            tab,
            nextCursor,
            rawPage.length === PROFILE_PAGE_SIZE && !!nextCursor,
          );
        }
      } catch (error) {
        if (!requestIsCurrent()) return;
        // A backend without the public routes passes the path on to the
        // signed-in API, which answers a guest 401 (or 404).
        if (readOnlyGuest && error instanceof ApiRequestError && (error.status === 401 || error.status === 404)) {
          setProfileSpots([]);
          setProfilePeople([]);
          updatePagination(tab, null, false);
          onGuestProfilesMissing?.();
          return;
        }
        if (append) {
          setSnack(t.profileLoadMoreFailed);
        } else {
          applyLocalContent(false);
          updatePagination(tab, null, false);
          setSnack(profileFromCacheMessage);
        }
      } finally {
        if (requestIsCurrent()) {
          if (append) {
            profileLoadMoreInFlightRef.current = false;
            setProfileLoadingMore(false);
          } else {
            setProfileContentLoading(false);
          }
        }
      }
    },
    [
      api,
      demo,
      followingIds,
      guestProfiles,
      localProfileFor,
      makeSpotWithMetrics,
      normalizeSpotList,
      onGuestProfilesMissing,
      profileContentRequestRef,
      profileLoadMoreInFlightRef,
      profilePaginationProfileIdRef,
      profilePaginationRef,
      readOnlyGuest,
      setProfileContentLoading,
      setProfileLoadingMore,
      setProfilePagination,
      setProfilePeople,
      setProfileSpots,
      setSnack,
      profileFromCacheMessage,
      spotsWithMetrics,
      t.profileLoadMoreFailed,
      updatePagination,
    ],
  );

  // A like or a feed refresh changes loadProfileContent, and reloading then
  // would drop the pages already loaded. A session change still reloads.
  const loadProfileContentRef = useRef(loadProfileContent);
  loadProfileContentRef.current = loadProfileContent;
  useLayoutEffect(() => {
    if (!profileOpen || !viewingProfile) return;
    void loadProfileContentRef.current(viewingProfile, profileTab);
  }, [api, demo, profileOpen, profileTab, readOnlyGuest, viewingProfile?.id]);

  const loadMoreProfileContent = useCallback(() => {
    if (
      !viewingProfile ||
      profileContentLoading ||
      profileLoadingMore ||
      !profilePagination[profileTab].hasMore
    ) {
      return;
    }
    void loadProfileContent(viewingProfile, profileTab, true);
  }, [
    loadProfileContent,
    profileContentLoading,
    profileLoadingMore,
    profilePagination,
    profileTab,
    viewingProfile,
  ]);

  return { loadMoreProfileContent, loadProfileContent, localProfileFor };
}
