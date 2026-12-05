import { useCallback, useRef, useState } from "react";

import type { ProfileTab, SpotWithMetrics, UserProfile, UserSummary } from "../../../app/types";
import { createProfilePaginationState, type ProfilePaginationState } from "../../profile/profilePagination";

export function useProfileState() {
  const profileContentRequestRef = useRef(0);
  const profileLoadMoreInFlightRef = useRef(false);
  const profilePaginationProfileIdRef = useRef<string | null>(null);
  const profilePaginationRef = useRef<ProfilePaginationState>(createProfilePaginationState());
  const [profileOpen, setProfileOpen] = useState(false);
  const [viewingProfile, setViewingProfile] = useState<UserProfile | null>(null);
  const [profileTab, setProfileTab] = useState<ProfileTab>("spots");
  const [profileSpots, setProfileSpots] = useState<SpotWithMetrics[]>([]);
  const [profilePeople, setProfilePeople] = useState<UserSummary[]>([]);
  const [profileContentLoading, setProfileContentLoading] = useState(false);
  const [profileLoadingMore, setProfileLoadingMore] = useState(false);
  const [profilePagination, setProfilePagination] =
    useState<ProfilePaginationState>(createProfilePaginationState);
  const [profileDisplayName, setProfileDisplayName] = useState("");
  const [profileHandle, setProfileHandle] = useState("");
  const [profileStatus, setProfileStatus] = useState("");
  const [profileBio, setProfileBio] = useState("");
  const [profileAvatarUrl, setProfileAvatarUrl] = useState<string | null>(null);
  // The server's small copy belongs to one original; a newly picked or
  // removed avatar has none until the profile is read again.
  const [avatarCopy, setAvatarCopy] = useState<{ original: string; small: string } | null>(null);
  const [profileCoverUrl, setProfileCoverUrl] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // A new or removed picture keeps the text being edited.
  const setProfileImagesFromData = useCallback((profile: UserProfile) => {
    if (!profile.mine) return;
    setProfileAvatarUrl(profile.avatarUrl ?? null);
    setAvatarCopy(
      profile.avatarUrl && profile.avatarSmallUrl
        ? { original: profile.avatarUrl, small: profile.avatarSmallUrl }
        : null,
    );
    setProfileCoverUrl(profile.coverUrl ?? null);
  }, []);

  const setProfileDraftFromData = useCallback((profile: UserProfile) => {
    if (!profile.mine) return;
    setProfileDisplayName(profile.displayName);
    setProfileHandle(profile.handle ?? "");
    setProfileStatus(profile.status ?? "");
    setProfileBio(profile.bio);
    setProfileImagesFromData(profile);
  }, [setProfileImagesFromData]);

  return {
    profileAvatarUrl,
    profileAvatarSmallUrl: avatarCopy?.original === profileAvatarUrl ? avatarCopy.small : null,
    profileBio,
    profileContentLoading,
    profileContentRequestRef,
    profileCoverUrl,
    profileDisplayName,
    profileHandle,
    profileLoadMoreInFlightRef,
    profileLoadingMore,
    profileOpen,
    profilePagination,
    profilePaginationProfileIdRef,
    profilePaginationRef,
    profilePeople,
    profileSpots,
    profileStatus,
    profileTab,
    savingProfile,
    setProfileAvatarUrl,
    setProfileBio,
    setProfileContentLoading,
    setProfileCoverUrl,
    setProfileDisplayName,
    setProfileDraftFromData,
    setProfileHandle,
    setProfileImagesFromData,
    setProfileLoadingMore,
    setProfileOpen,
    setProfilePagination,
    setProfilePeople,
    setProfileSpots,
    setProfileStatus,
    setProfileTab,
    setSavingProfile,
    setViewingProfile,
    viewingProfile,
  };
}

export type ProfileState = ReturnType<typeof useProfileState>;
