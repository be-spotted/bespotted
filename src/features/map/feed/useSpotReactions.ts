import { useRef } from "react";

import type { AppLanguage, Spot, SpotWithMetrics } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import type { BespottedApi } from "../../../lib/api/client";
import { isLocalOnlySpot, writeDemoSavedSpotIds } from "../../spots/storage";
import type { TrackEvent } from "../session/useMapSession";
import {
  createInFlightGuard,
  demoSavedIds,
  patchById,
  toggledCount,
  withSavedState,
} from "./spotReactions";

type StateSetter<T> = (value: T | ((previous: T) => T)) => void;

export type SpotReactionsInput = {
  api: BespottedApi;
  canInteract: (reason: string) => boolean;
  demo: boolean;
  makeSpotWithMetrics: (spot: Spot) => SpotWithMetrics;
  selected: SpotWithMetrics | null;
  setProfileSpots: StateSetter<SpotWithMetrics[]>;
  setReplying: StateSetter<SpotWithMetrics | null>;
  setSavedSpots: StateSetter<SpotWithMetrics[]>;
  setSelected: StateSetter<SpotWithMetrics | null>;
  setSnack: (message: string) => void;
  setSpots: StateSetter<Spot[]>;
  spots: Spot[];
  spotsWithMetrics: SpotWithMetrics[];
  t: (typeof COPY)[AppLanguage];
  track: TrackEvent;
  writeSpotCache: (spots: Spot[]) => Promise<void>;
};

export function useSpotReactions({
  api,
  canInteract,
  demo,
  makeSpotWithMetrics,
  selected,
  setProfileSpots,
  setReplying,
  setSavedSpots,
  setSelected,
  setSnack,
  setSpots,
  spots,
  spotsWithMetrics,
  t,
  track,
  writeSpotCache,
}: SpotReactionsInput) {
  const guardRef = useRef(createInFlightGuard());

  const patchSpotEverywhere = (spot: Spot, patch: Partial<Spot>) => {
    setSpots((previous) => {
      const next = patchById(previous, spot.id, patch);
      void writeSpotCache(next);
      return next;
    });
    setProfileSpots((previous) => patchById(previous, spot.id, patch));
    setSelected((previous) =>
      previous?.id === spot.id ? { ...previous, ...patch } : previous,
    );
    setReplying((previous) =>
      previous?.id === spot.id ? { ...previous, ...patch } : previous,
    );
  };

  const toggleLikeOnce = async (spot: Spot) => {
    if (!canInteract("like")) return;
    if (spot.mine) return;
    const apply = (liked: boolean, likesCount: number) => {
      patchSpotEverywhere(spot, { liked, likesCount });
      setSavedSpots((previous) =>
        patchById(previous, spot.id, { liked, likesCount }),
      );
    };
    const optimisticLiked = !spot.liked;
    apply(optimisticLiked, toggledCount(spot.likesCount, spot.liked));
    track("spot_like_toggled", {
      liked: optimisticLiked,
      local_only: demo || isLocalOnlySpot(spot),
      surface: selected?.id === spot.id ? "detail" : "feed",
    });
    if (demo || isLocalOnlySpot(spot)) return;
    try {
      const result = await api.spots.toggleLike(spot.id);
      apply(result.liked, result.likesCount);
    } catch {
      apply(!!spot.liked, Math.max(0, spot.likesCount ?? 0));
      setSnack(t.reactionSaveFailed);
    }
  };

  const toggleSaveOnce = async (spot: Spot) => {
    if (!canInteract("save")) return;
    const apply = (saved: boolean, savesCount: number) => {
      patchSpotEverywhere(spot, { saved, savesCount });
      setSavedSpots((previous) =>
        withSavedState(
          previous,
          spot.id,
          saved,
          savesCount,
          () =>
            spotsWithMetrics.find((item) => item.id === spot.id) ??
            makeSpotWithMetrics(spot),
        ),
      );
    };
    const optimisticSaved = !spot.saved;
    apply(optimisticSaved, toggledCount(spot.savesCount, spot.saved));
    track("spot_save_toggled", {
      saved: optimisticSaved,
      local_only: demo || isLocalOnlySpot(spot),
      surface: selected?.id === spot.id ? "detail" : "feed",
    });
    if (demo || isLocalOnlySpot(spot)) {
      if (demo)
        await writeDemoSavedSpotIds(
          demoSavedIds(spots, spot.id, optimisticSaved),
        );
      return;
    }
    try {
      const result = await api.spots.toggleSave(spot.id);
      apply(result.saved, result.savesCount);
    } catch {
      apply(!!spot.saved, Math.max(0, spot.savesCount ?? 0));
      setSnack(t.spotSaveFailed);
    }
  };

  const toggleLike = (spot: Spot) =>
    guardRef.current(`like:${spot.id}`, () => toggleLikeOnce(spot));
  const toggleSave = (spot: Spot) =>
    guardRef.current(`save:${spot.id}`, () => toggleSaveOnce(spot));

  return { toggleLike, toggleSave };
}
