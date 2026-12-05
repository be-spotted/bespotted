import type { Dispatch, SetStateAction } from "react";

import type { SpotWithMetrics, UserProfile } from "@shared/app/types";
import { normalizeSpotList } from "@shared/features/spots/storage";
import { useProfilePanels } from "@shared/features/profile/useProfilePanels";

import type { AnalyticsProperties } from "../../../lib/analytics";
import type { useFeedHubs } from "@shared/features/map/feed/useFeedHubs";
import type { FeedCtx } from "./useFeedController";
import type { useCountryCity } from "./useCountryCity";
import type { useMapCities } from "@shared/features/map/feed/useMapCities";
import type { useMapPlaceChoice } from "./useMapPlaceChoice";
import type { useMapSpotCards } from "@shared/features/map/feed/useMapSpotCards";
import type { useMapSpotMetrics } from "@shared/features/map/feed/useMapSpotStore";

type HubsCtx = FeedCtx &
  ReturnType<typeof useMapPlaceChoice> &
  ReturnType<typeof useFeedHubs> &
  ReturnType<typeof useMapSpotMetrics> &
  ReturnType<typeof useMapSpotCards> &
  ReturnType<typeof useMapCities> &
  ReturnType<typeof useCountryCity>;

type PanelsOutput = {
  closeProfileEditor: () => void;
  closeSavedSpots: () => void;
  fullScreenOpen: boolean;
  loadSavedSpots: () => Promise<void>;
  openProfileEditor: () => void;
  openSavedSpots: () => void;
  profileEditorOpen: boolean;
  savedSpots: SpotWithMetrics[];
  savedSpotsLoading: boolean;
  savedSpotsOpen: boolean;
  setSavedSpots: Dispatch<SetStateAction<SpotWithMetrics[]>>;
  setProfileEditorOpen: Dispatch<SetStateAction<boolean>>;
  setSavedSpotsOpen: Dispatch<SetStateAction<boolean>>;
};

// Runs the shared hook as is. It writes its results onto the context object,
// and reads displayedProfile from it at call time, which MapScreen binds
// once the profile controller has computed it.
export function useProfilePanelsWeb(c: HubsCtx) {
  const panelCtx: Parameters<typeof useProfilePanels>[0] = {
    api: c.api,
    canInteract: c.canInteract,
    demo: c.demo,
    fullScreenOpen: c.fullScreenOpen,
    makeSpotWithMetrics: c.makeSpotWithMetrics,
    normalizeSpotList,
    profileOpen: c.profileOpen,
    readOnlyGuest: c.readOnlyGuest,
    requireAuth: c.requireAuth,
    setProfileDraftFromData: c.setProfileDraftFromData,
    setProfileOpen: c.setProfileOpen,
    setSnack: c.setSnack,
    spotsWithMetrics: c.spotsWithMetrics,
    t: c.t,
    track: (event, properties) => c.track(event, properties as AnalyticsProperties),
  };
  useProfilePanels(panelCtx);
  const output = panelCtx as unknown as PanelsOutput;
  return {
    closeProfileEditor: output.closeProfileEditor,
    // The shared close reopens the profile Saved came from; on the web the back
    // stack (useBackStack) does that for every panel.
    closeSavedSpots: () => output.setSavedSpotsOpen(false),
    fullScreenOpen: output.fullScreenOpen,
    loadSavedSpots: output.loadSavedSpots,
    openProfileEditor: output.openProfileEditor,
    openSavedSpots: output.openSavedSpots,
    profileEditorOpen: output.profileEditorOpen,
    savedSpots: output.savedSpots,
    savedSpotsLoading: output.savedSpotsLoading,
    savedSpotsOpen: output.savedSpotsOpen,
    setSavedSpots: output.setSavedSpots,
    setProfileEditorOpen: output.setProfileEditorOpen,
    setSavedSpotsOpen: output.setSavedSpotsOpen,
    bindDisplayedProfile: (profile: UserProfile) => {
      panelCtx.displayedProfile = profile;
    },
  };
}

export type PanelsCtx = HubsCtx & ReturnType<typeof useProfilePanelsWeb>;
