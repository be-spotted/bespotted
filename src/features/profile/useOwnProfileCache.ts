import { useEffect } from "react";

import type { UserProfile } from "../../app/types";
import type { BespottedApi } from "../../lib/api/client";
import { readCachedOwnProfile, writeCachedOwnProfile } from "./profileCache";

type OwnProfileCacheOptions = {
  api: BespottedApi;
  currentUserId: string;
  demo: boolean;
  setProfileDraftFromData: (profile: UserProfile) => void;
  setViewingProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  viewingProfile: UserProfile | null;
};

export function useOwnProfileCache({
  api,
  currentUserId,
  demo,
  setProfileDraftFromData,
  setViewingProfile,
  viewingProfile,
}: OwnProfileCacheOptions) {
  useEffect(() => {
    if (demo || !currentUserId) return;
    let active = true;

    const applyOwnProfile = (profile: UserProfile) => {
      if (!active || profile.id !== currentUserId || !profile.mine) return;
      setProfileDraftFromData(profile);
      setViewingProfile((previous) =>
        !previous || previous.id === currentUserId ? profile : previous,
      );
    };

    void (async () => {
      const cachedProfile = await readCachedOwnProfile(currentUserId);
      if (cachedProfile) applyOwnProfile(cachedProfile);
      try {
        const profile = await api.users.get(currentUserId);
        applyOwnProfile(profile);
        await writeCachedOwnProfile(profile);
      } catch {
        // The exact per-account cache remains the offline fallback.
      }
    })();

    return () => {
      active = false;
    };
  }, [api, currentUserId, demo, setProfileDraftFromData, setViewingProfile]);

  useEffect(() => {
    if (demo || !viewingProfile?.mine || viewingProfile.id !== currentUserId) {
      return;
    }
    void writeCachedOwnProfile(viewingProfile).catch(() => undefined);
  }, [currentUserId, demo, viewingProfile]);
}
