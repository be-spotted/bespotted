import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Dispatch, SetStateAction } from "react";
import { Keyboard } from "react-native";

import type {
  AppLanguage,
  Reply,
  Spot,
  SpotWithMetrics,
} from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import type { BespottedApi } from "../../../lib/api/client";
import {
  DEMO_FOLLOWS_STORE,
  DEMO_REPLIES_STORE,
  DEMO_SAVED_SPOTS_STORE,
  DEMO_STORE,
} from "../../../lib/configConstants";
import {
  forgetPendingSpotDelete,
  isLocalOnlySpot,
  rememberPendingSpotDelete,
} from "../../spots/storage";
import { MAP_COPY } from "../mapCopy";

type StateSetter<T> = Dispatch<SetStateAction<T>>;

export type MapAlert = (
  title: string,
  message?: string,
  buttons?: {
    text: string;
    style?: "default" | "cancel" | "destructive";
    onPress?: () => void;
  }[],
) => void;

export type SpotRemovalInput = {
  alert: MapAlert;
  api: BespottedApi;
  canInteract: (reason: string) => boolean;
  currentUserId: string;
  demo: boolean;
  language: AppLanguage;
  loadSpots: () => Promise<unknown>;
  resetComposerDraft: () => void;
  setComposer: (open: boolean) => void;
  setEditingSpot: StateSetter<SpotWithMetrics | null>;
  setFollowingIds: (ids: Set<string>) => void;
  setProfileSpots: StateSetter<SpotWithMetrics[]>;
  setReplies: StateSetter<Reply[]>;
  setReplyTarget: (reply: Reply | null) => void;
  setReplying: StateSetter<SpotWithMetrics | null>;
  setSelected: StateSetter<SpotWithMetrics | null>;
  setSnack: (message: string) => void;
  setSpots: StateSetter<Spot[]>;
  spots: Spot[];
  t: (typeof COPY)[AppLanguage];
  writeSpotCache: (spots: Spot[]) => Promise<void>;
};

export function useSpotRemoval({
  alert,
  api,
  canInteract,
  currentUserId,
  demo,
  language,
  loadSpots,
  resetComposerDraft,
  setComposer,
  setEditingSpot,
  setFollowingIds,
  setProfileSpots,
  setReplies,
  setReplyTarget,
  setReplying,
  setSelected,
  setSnack,
  setSpots,
  spots,
  t,
  writeSpotCache,
}: SpotRemovalInput) {
  const copy = MAP_COPY[language];
  const pendingSpotDeleteScope = `user:${currentUserId}`;

  const deleteSpot = async (spot: Spot) => {
    if (!canInteract("delete_spot")) return;
    if (!spot.mine && !demo) return setSnack(copy.spotDeleteOnlyOwn);
    try {
      const removeLocalSpot = async (next: Spot[], persistCache = !demo) => {
        // A function, so a list holding more than `spots` (the web map's)
        // loses the post too.
        setSpots((prev) => prev.filter((item) => item.id !== spot.id));
        setProfileSpots((prev) => prev.filter((item) => item.id !== spot.id));
        setSelected((prev) => (prev?.id === spot.id ? null : prev));
        setReplying((prev) => (prev?.id === spot.id ? null : prev));
        setReplyTarget(null);
        setReplies((prev) => prev.filter((reply) => reply.spotId !== spot.id));
        setEditingSpot((prev) => (prev?.id === spot.id ? null : prev));
        setComposer(false);
        resetComposerDraft();
        Keyboard.dismiss();
        if (persistCache) await writeSpotCache(next);
      };
      const next = spots.filter((item) => item.id !== spot.id);
      if (demo || isLocalOnlySpot(spot)) {
        const mine = next.filter((item) => item.authorId === "demo-user");
        if (demo) await AsyncStorage.setItem(DEMO_STORE, JSON.stringify(mine));
        await removeLocalSpot(next, !demo);
        setSnack(copy.spotDeleted);
        return;
      }
      await removeLocalSpot(next);
      try {
        await api.spots.remove(spot.id);
        await forgetPendingSpotDelete(spot.id, pendingSpotDeleteScope);
        setSnack(copy.spotDeleted);
      } catch {
        await rememberPendingSpotDelete(spot.id, pendingSpotDeleteScope);
        setSnack(copy.spotDeletedPending);
      }
    } catch {
      setSnack(copy.spotDeleteFailed);
    }
  };

  const confirmDeleteSpot = (spot: Spot) => {
    if (!canInteract("delete_spot")) return;
    if (!spot.mine && !demo) {
      setSnack(copy.spotDeleteOnlyOwn);
      return;
    }
    alert(t.deletePostConfirmTitle, t.deletePostConfirmBody, [
      { text: t.cancel, style: "cancel" },
      {
        text: t.deletePost,
        style: "destructive",
        onPress: () => void deleteSpot(spot),
      },
    ]);
  };

  const resetDemoData = async () => {
    if (!canInteract("reset_demo")) return;
    await AsyncStorage.multiRemove([
      DEMO_STORE,
      DEMO_REPLIES_STORE,
      DEMO_FOLLOWS_STORE,
      DEMO_SAVED_SPOTS_STORE,
    ]);
    setReplies([]);
    setFollowingIds(new Set());
    await loadSpots();
    setSnack(copy.demoReset);
  };

  return { confirmDeleteSpot, deleteSpot, resetDemoData };
}
