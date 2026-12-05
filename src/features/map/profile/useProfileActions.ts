import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMemo, useRef } from "react";

import type {
  AppLanguage,
  PickedImageAsset,
  ProfileTab,
  Spot,
  SpotWithMetrics,
  UserProfile,
} from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { isMediaRejection, userErrorMessage } from "../../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../../lib/api/client";
import { DEMO_FOLLOWS_STORE } from "../../../lib/configConstants";
import { imageBlobForForm, mediaUrlFor } from "../../../lib/media";
import { profileHandleFor } from "../../../lib/text";
import { readCachedOwnProfile, writeCachedOwnProfile } from "../../profile/profileCache";
import { useOwnProfileCache } from "../../profile/useOwnProfileCache";
import { useProfileContent } from "../../profile/useProfileContent";
import { MAP_COPY } from "../mapCopy";
import { withExtras } from "../screen/withExtras";
import type { TrackEvent } from "../session/useMapSession";
import {
  peopleAfterFollow,
  profileAfterFollow,
  removesFromFollowingList,
  validateProfileDraft,
} from "./profileLogic";
import type { ProfileState } from "./useProfileState";

type StateSetter<T> = (value: T | ((previous: T) => T)) => void;

export type ProfileActionsInput = ProfileState & {
  api: BespottedApi;
  canInteract: (reason: string) => boolean;
  currentUserId: string;
  demo: boolean;
  effectiveUserAvatar: string | null;
  followingIds: Set<string>;
  language: AppLanguage;
  makeSpotWithMetrics: (spot: Spot) => SpotWithMetrics;
  normalizeSpotList: (spots: Spot[], options?: { includeExpired?: boolean }) => Spot[];
  pickProfileImageAsset: (kind: "avatar" | "cover") => Promise<PickedImageAsset | null>;
  readOnlyGuest: boolean;
  guestProfiles?: boolean;
  onGuestProfilesMissing?: () => void;
  requireAuth: (reason: string) => boolean;
  setFollowingIds: (ids: Set<string>) => void;
  setProfileEditorOpen: (open: boolean) => void;
  setSelected: StateSetter<SpotWithMetrics | null>;
  setSettingsOpen: (open: boolean) => void;
  setSnack: (message: string) => void;
  setSpots: StateSetter<Spot[]>;
  spotsWithMetrics: SpotWithMetrics[];
  t: (typeof COPY)[AppLanguage];
  track: TrackEvent;
  userName: string;
  writeSpotCache: (spots: Spot[]) => Promise<void>;
};

export function useProfileActions(input: ProfileActionsInput) {
  const {
    api,
    canInteract,
    currentUserId,
    demo,
    effectiveUserAvatar,
    followingIds,
    language,
    normalizeSpotList,
    pickProfileImageAsset,
    profileBio,
    profileCoverUrl,
    profileDisplayName,
    profileHandle,
    profileStatus,
    profileTab,
    readOnlyGuest,
    requireAuth,
    setFollowingIds,
    setProfileAvatarUrl,
    setProfileCoverUrl,
    setProfileDraftFromData,
    setProfileImagesFromData,
    setProfileEditorOpen,
    setProfileOpen,
    setProfilePeople,
    setProfileTab,
    setSavingProfile,
    setSelected,
    setSettingsOpen,
    setSnack,
    setSpots,
    setViewingProfile,
    t,
    track,
    userName,
    viewingProfile,
    writeSpotCache,
  } = input;
  const copy = MAP_COPY[language];
  const profileHeaderRequest = useRef(0);

  const { loadMoreProfileContent, loadProfileContent, localProfileFor } = useProfileContent(
    withExtras<Parameters<typeof useProfileContent>[0]>(input, {
      effectiveProfileBio: profileBio,
      effectiveProfileDisplayName: profileDisplayName,
      effectiveProfileHandle: profileHandle,
      effectiveProfileStatus: profileStatus,
      effectiveUserCover: profileCoverUrl,
      profileFromCacheMessage: copy.profileFromCache,
    }),
  );

  useOwnProfileCache({
    api,
    currentUserId,
    demo,
    setProfileDraftFromData,
    setViewingProfile,
    viewingProfile,
  });

  const keepOrReplace = (profile: UserProfile) => (previous: UserProfile | null) =>
    !previous || previous.mine || previous.id === profile.id ? profile : previous;

  const openProfile = async (userId: string) => {
    if (!userId) return;
    const request = ++profileHeaderRequest.current;
    track("profile_opened", { own_profile: userId === currentUserId, source: "author" });
    const cachedProfile = localProfileFor(userId);
    setViewingProfile(cachedProfile);
    setProfileDraftFromData(cachedProfile);
    setProfileTab("spots");
    setProfileOpen(true);
    if (demo) return;
    try {
      const profile = await api.users.get(userId, { guest: readOnlyGuest });
      if (request !== profileHeaderRequest.current) return;
      setProfileDraftFromData(profile);
      setViewingProfile(profile);
    } catch {
      if (request !== profileHeaderRequest.current) return;
      // The stored copy is all there is: show it as it is.
      setViewingProfile((previous) => (previous?.id === userId ? { ...previous, partial: false } : previous));
      setSnack(copy.profileFromCache);
    }
  };

  const refreshProfile = async (userId: string) => {
    if (demo) return;
    const request = ++profileHeaderRequest.current;
    try {
      const profile = await api.users.get(userId, { guest: readOnlyGuest });
      if (request !== profileHeaderRequest.current) return;
      if (profile.mine) setProfileDraftFromData(profile);
      setViewingProfile(profile);
    } catch {
      if (request !== profileHeaderRequest.current) return;
      const profile = localProfileFor(userId);
      if (profile.mine) setProfileDraftFromData(profile);
      setViewingProfile((previous) =>
        previous?.id === userId ? { ...profile, isFollowing: previous.isFollowing } : previous,
      );
    }
  };

  const saveProfile = async () => {
    if (!canInteract("edit_profile")) return copy.profileSaveNeedsLogin;
    const draft = validateProfileDraft(
      {
        displayName: profileDisplayName,
        handle: profileHandle,
        status: profileStatus,
        bio: profileBio,
      },
      viewingProfile,
    );
    if (draft.error) {
      return draft.error === "name" ? copy.profileNameRequired : copy.profileHandleInvalid;
    }
    if (demo) {
      const profile: UserProfile = {
        ...localProfileFor(currentUserId || "demo-user"),
        ...draft.update,
        mine: true,
        handle: draft.handle || draft.currentHandle,
      };
      setProfileDraftFromData(profile);
      setViewingProfile(profile);
      setSnack(copy.profileSavedDemo);
      setProfileEditorOpen(false);
      setProfileOpen(true);
      track("profile_saved", { local_only: true });
      return null;
    }
    setSavingProfile(true);
    try {
      const profile = await api.users.updateMe(draft.update);
      setProfileDraftFromData(profile);
      setViewingProfile(keepOrReplace(profile));
      setSnack(copy.profileSaved);
      setProfileEditorOpen(false);
      setProfileOpen(true);
      track("profile_saved", { local_only: false });
      return null;
    } catch (error: unknown) {
      return userErrorMessage(error, copy.profileSaveFailed, language);
    } finally {
      setSavingProfile(false);
    }
  };

  const applyAvatarToOwnSpots = (profile: UserProfile) => {
    setSpots((previous) => {
      const next = normalizeSpotList(
        previous.map((spot) =>
          spot.authorId === profile.id
            ? { ...spot, authorName: profile.displayName, authorAvatar: profile.avatarUrl }
            : spot,
        ),
      );
      void writeSpotCache(next);
      return next;
    });
    setSelected((previous) =>
      previous?.authorId === profile.id
        ? { ...previous, authorName: profile.displayName, authorAvatar: profile.avatarUrl }
        : previous,
    );
  };

  const removeProfileAvatar = async (): Promise<string | null> => {
    if (requireAuth("profile_avatar_remove")) return null;
    if (demo) {
      setProfileAvatarUrl(null);
      setViewingProfile((previous) => (previous?.mine ? { ...previous, avatarUrl: null } : previous));
      return null;
    }
    setSavingProfile(true);
    try {
      const profile = await api.users.removeAvatar();
      setProfileImagesFromData(profile);
      setViewingProfile(keepOrReplace(profile));
      applyAvatarToOwnSpots(profile);
      setSnack(copy.avatarRemoved);
      return null;
    } catch (error: unknown) {
      return userErrorMessage(error, copy.avatarRemoveFailed, language);
    } finally {
      setSavingProfile(false);
    }
  };

  const chooseProfileImage = async (kind: "avatar" | "cover"): Promise<string | null> => {
    if (!canInteract(`profile_${kind}`)) return null;
    const cover = kind === "cover";
    const imageAsset = await pickProfileImageAsset(kind);
    if (!imageAsset) return null;
    const imageUri = imageAsset.uri;
    if (demo) {
      if (cover) setProfileCoverUrl(imageUri);
      else setProfileAvatarUrl(imageUri);
      setViewingProfile((previous) =>
        previous?.mine ? { ...previous, [cover ? "coverUrl" : "avatarUrl"]: imageUri } : previous,
      );
      setSnack(cover ? t.coverChangedLocal : copy.avatarChangedLocal);
      return null;
    }
    setSavingProfile(true);
    try {
      const upload = await imageBlobForForm(imageAsset, kind);
      const form = new FormData();
      form.append(kind, upload.blob, upload.fileName);
      const profile = await api.users.uploadMedia(kind, form);
      setProfileImagesFromData(profile);
      setViewingProfile(keepOrReplace(profile));
      if (!cover) applyAvatarToOwnSpots(profile);
      setSnack(cover ? t.coverSaved : copy.avatarSaved);
      return null;
    } catch (error: unknown) {
      return isMediaRejection(error)
        ? copy.profileImageRejected
        : userErrorMessage(error, cover ? t.coverSaveFailed : copy.avatarSaveFailed, language);
    } finally {
      setSavingProfile(false);
    }
  };

  const openOwnProfileOn = async (tab: ProfileTab) => {
    if (requireAuth("own_profile")) return;
    track("profile_opened", { own_profile: true, source: "top_bar" });
    const open = (profile: UserProfile) => {
      setProfileDraftFromData(profile);
      setViewingProfile(profile);
      setProfileTab(tab);
      setProfileOpen(true);
    };
    if (demo) {
      open(localProfileFor("demo-user"));
      return;
    }
    if (!currentUserId) {
      setSnack(copy.profileNotReady);
      return;
    }
    const request = ++profileHeaderRequest.current;
    const inMemoryProfile =
      viewingProfile?.mine && viewingProfile.id === currentUserId ? viewingProfile : null;
    const cachedProfile = inMemoryProfile ?? (await readCachedOwnProfile(currentUserId));
    if (request !== profileHeaderRequest.current) return;
    if (cachedProfile) open(cachedProfile);
    try {
      const profile = await api.users.get(currentUserId);
      await writeCachedOwnProfile(profile);
      if (request !== profileHeaderRequest.current) return;
      open(profile);
    } catch {
      if (request !== profileHeaderRequest.current) return;
      if (!cachedProfile) open(localProfileFor(currentUserId));
      setSnack(copy.profileFromCache);
    }
  };

  const openOwnProfile = () => openOwnProfileOn("spots");
  const openOwnFollowing = () => openOwnProfileOn("following");

  const openSettings = () => {
    track("settings_opened", { source: "top_bar" });
    const fallbackProfile = viewingProfile?.mine
      ? viewingProfile
      : localProfileFor(currentUserId || "demo-user");
    setProfileDraftFromData(fallbackProfile);
    setSettingsOpen(true);
    if (!demo && currentUserId) {
      void api.users
        .get(currentUserId)
        .then((profile) => {
          setProfileDraftFromData(profile);
          setViewingProfile(keepOrReplace(profile));
        })
        .catch(() => setSnack(copy.settingsFromCache));
    }
  };

  const followProfile = async (userId: string, isFollowing: boolean) => {
    if (!canInteract("follow")) return;
    if (!userId || userId === currentUserId || userId === "demo-user") {
      return setSnack(copy.ownProfile);
    }
    const nextIsFollowing = !isFollowing;
    const applyFollowState = (following: boolean) => {
      setViewingProfile((previous) => profileAfterFollow(previous, userId, following));
      setProfilePeople((previous) =>
        peopleAfterFollow(
          previous,
          userId,
          following,
          removesFromFollowingList(profileTab, viewingProfile),
        ),
      );
    };
    const doneMessage = isFollowing ? copy.contactRemoved : copy.contactAdded;
    if (demo) {
      const next = new Set(followingIds);
      if (isFollowing) next.delete(userId);
      else next.add(userId);
      setFollowingIds(next);
      await AsyncStorage.setItem(DEMO_FOLLOWS_STORE, JSON.stringify(Array.from(next)));
      applyFollowState(nextIsFollowing);
      setSnack(doneMessage);
      track("profile_follow_toggled", { following: nextIsFollowing, local_only: true });
      return;
    }
    const refreshOpenProfile = viewingProfile?.id === userId || viewingProfile?.mine;
    try {
      applyFollowState(nextIsFollowing);
      await api.users.setFollowing(userId, !isFollowing);
      if (viewingProfile && refreshOpenProfile) await refreshProfile(viewingProfile.id);
      track("profile_follow_toggled", { following: nextIsFollowing });
      setSnack(doneMessage);
    } catch {
      applyFollowState(isFollowing);
      if (viewingProfile && refreshOpenProfile) void refreshProfile(viewingProfile.id);
      setSnack(copy.followFailed);
    }
  };

  const displayedProfile = useMemo(
    () => viewingProfile ?? localProfileFor(currentUserId || "demo-user"),
    [currentUserId, localProfileFor, viewingProfile],
  );

  return {
    chooseProfileAvatar: () => chooseProfileImage("avatar"),
    chooseProfileCover: () => chooseProfileImage("cover"),
    displayedProfile,
    displayedProfileAvatar:
      displayedProfile.avatarUrl || (displayedProfile.mine ? effectiveUserAvatar : null),
    displayedProfileBio: displayedProfile.bio?.trim() ?? "",
    displayedProfileCover: mediaUrlFor(
      displayedProfile.coverUrl || (displayedProfile.mine ? profileCoverUrl : null),
    ),
    displayedProfileHandle: profileHandleFor(displayedProfile),
    displayedProfileName: displayedProfile.displayName || userName,
    displayedProfileStatus: displayedProfile.status?.trim() ?? "",
    followProfile,
    loadMoreProfileContent,
    loadProfileContent,
    localProfileFor,
    openOwnFollowing,
    openOwnProfile,
    openProfile,
    openSettings,
    profileContentHasRows:
      profileTab === "spots" ? input.profileSpots.length > 0 : input.profilePeople.length > 0,
    refreshProfile,
    removeProfileAvatar,
    saveProfile,
  };
}
