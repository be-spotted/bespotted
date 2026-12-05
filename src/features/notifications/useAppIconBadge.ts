import * as Notifications from "expo-notifications";
import { useEffect } from "react";

import { appIconBadgeCount } from "./appIconBadge";

// Sets the launcher badge, and clears it at 0 (sign-out included). Launchers
// without badge support answer false, which is fine: the count is a hint.
export function useAppIconBadge(input: Parameters<typeof appIconBadgeCount>[0]) {
  const count = appIconBadgeCount(input);
  useEffect(() => {
    void Notifications.setBadgeCountAsync(count).catch(() => false);
  }, [count]);
}
