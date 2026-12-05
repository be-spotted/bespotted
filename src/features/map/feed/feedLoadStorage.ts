import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Spot } from "../../../app/types";
import { DEMO_STORE } from "../../../lib/configConstants";
import { sampleSpots } from "../../spots/demoData";
import { retryPendingSpotDeletes } from "../../spots/pendingSpotDeletes";
import { applySavedSpotIds, normalizeSpotList, readDemoSavedSpotIds, readPendingSpotDeletes, writePendingSpotDeletes } from "../../spots/storage";
import type { FeedApi } from "./feedLoad";

export async function readDemoFeed() {
  const saved = await AsyncStorage.getItem(DEMO_STORE);
  const savedSpotIds = await readDemoSavedSpotIds();
  return applySavedSpotIds(
    normalizeSpotList([...sampleSpots, ...(saved ? (JSON.parse(saved) as Spot[]) : [])]),
    savedSpotIds,
  );
}

// Deletes that failed earlier are sent again before a list loads; the ones
// still pending are hidden from it.
export async function pendingSpotDeletesFor(api: FeedApi, currentUserId: string | null) {
  const scope = `user:${currentUserId}`;
  let pending = await readPendingSpotDeletes(scope);
  if (pending.size) {
    pending = await retryPendingSpotDeletes(pending, async (id: string) => {
      await api.spots.remove(id);
    });
    await writePendingSpotDeletes(pending, scope);
  }
  return pending;
}
