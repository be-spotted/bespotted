import { useCallback, useState } from "react";

import type { Spot, SpotWithMetrics, UserProfile } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { userErrorMessage } from "../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../lib/api/client";
import { inServerOrder, orderSavedSpots } from "./savedOrder";

type ProfilePanelsContext = {
  api: BespottedApi;
  canInteract: (reason: string) => boolean;
  demo: boolean;
  makeSpotWithMetrics: (spot: Spot) => SpotWithMetrics;
  normalizeSpotList: (spots: Spot[]) => Spot[];
  profileOpen: boolean;
  readOnlyGuest: boolean;
  requireAuth: (reason: string) => boolean;
  setProfileDraftFromData: (profile: UserProfile) => void;
  setProfileOpen: (open: boolean) => void;
  setSnack: (message: string) => void;
  spotsWithMetrics: SpotWithMetrics[];
  t: (typeof COPY)["pl" | "en"];
  track: (event: string, properties?: Record<string, unknown>) => void;
  displayedProfile?: UserProfile;
  [key: string]: unknown;
};

export function useProfilePanels(ctx: ProfilePanelsContext) {
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [savedSpotsOpen, setSavedSpotsOpen] = useState(false);
  const [savedSpotsReturnToProfile, setSavedSpotsReturnToProfile] =
    useState(false);
  const [savedSpotsLoading, setSavedSpotsLoading] = useState(false);
  const [savedSpots, setSavedSpots] = useState<SpotWithMetrics[]>([]);

  const loadSavedSpots = useCallback(async () => {
    if (ctx.demo) {
      setSavedSpots(orderSavedSpots(ctx.spotsWithMetrics.filter((spot) => spot.saved), Date.now()));
      return;
    }
    setSavedSpotsLoading(true);
    try {
      const saved = await ctx.api.spots.list({ savedOnly: true, sort: "saved", limit: 100 });
      const loaded = ctx
        .normalizeSpotList(saved)
        .map(ctx.makeSpotWithMetrics);
      const kept = inServerOrder(saved, loaded.filter((spot) => spot.saved));
      setSavedSpots(orderSavedSpots(kept, Date.now()));
    } catch (error: unknown) {
      ctx.setSnack(userErrorMessage(error, ctx.t.savedSpotsLoadFailed));
    } finally {
      setSavedSpotsLoading(false);
    }
  }, [ctx]);

  const openSavedSpots = useCallback(() => {
    if (ctx.readOnlyGuest && ctx.requireAuth("saved_spots")) return;
    setProfileEditorOpen(false);
    setSavedSpotsReturnToProfile(ctx.profileOpen);
    ctx.setProfileOpen(false);
    setSavedSpotsOpen(true);
    ctx.track("saved_spots_opened", {
      saved_count: ctx.spotsWithMetrics.filter((spot) => spot.saved).length,
      surface: "panel",
    });
    void loadSavedSpots();
  }, [ctx, loadSavedSpots]);

  const closeSavedSpots = useCallback(() => {
    setSavedSpotsOpen(false);
    if (savedSpotsReturnToProfile) ctx.setProfileOpen(true);
    setSavedSpotsReturnToProfile(false);
  }, [ctx, savedSpotsReturnToProfile]);

  const openProfileEditor = useCallback(() => {
    if (!ctx.canInteract("edit_profile")) return;
    setSavedSpotsOpen(false);
    if (ctx.displayedProfile?.mine) {
      ctx.setProfileDraftFromData(ctx.displayedProfile);
    }
    setProfileEditorOpen(true);
  }, [ctx]);

  const closeProfileEditor = useCallback(() => {
    setProfileEditorOpen(false);
  }, []);

  Object.assign(ctx, {
    closeProfileEditor,
    closeSavedSpots,
    fullScreenOpen: !!ctx.fullScreenOpen || profileEditorOpen || savedSpotsOpen,
    loadSavedSpots,
    openProfileEditor,
    openSavedSpots,
    profileEditorOpen,
    savedSpots,
    savedSpotsLoading,
    savedSpotsOpen,
    setSavedSpots,
    setProfileEditorOpen,
    setSavedSpotsOpen,
  });
}
