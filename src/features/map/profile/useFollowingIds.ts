import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

import { DEMO_FOLLOWS_STORE } from "../../../lib/configConstants";

export function useFollowingIds(demo: boolean) {
  const [followingIds, setFollowingIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!demo) {
      setFollowingIds(new Set());
      return;
    }
    AsyncStorage.getItem(DEMO_FOLLOWS_STORE)
      .then((value) => {
        if (!value) return;
        const ids = JSON.parse(value) as string[];
        setFollowingIds(new Set(ids.filter(Boolean)));
      })
      .catch(() => {});
  }, [demo]);

  return { followingIds, setFollowingIds };
}
