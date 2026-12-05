import type { useAuth, useUser } from "@clerk/expo";
import * as Linking from "expo-linking";
import { useCallback, useMemo, type RefObject } from "react";

import type { AppLanguage, Spot } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import type { useAnalytics } from "../../../lib/analytics";
import { API_URL } from "../../../lib/config";
import { Alert as UiAlert } from "../../../ui";
import { useAccountRestrictionDialog } from "../../moderation/useAccountRestrictionDialog";
import { readSpotCache as readStoredSpotCache, spotCacheScopeFor, spotCacheStoreKey, writeSpotCache as writeStoredSpotCache } from "../../spots/storage";
import type { MemberSnapshot } from "../../auth/lastAuthState";
import type { KeptListTag } from "../feed/feedLoad";
import { useLegalGate } from "../legal/useLegalGate";
import { useMapSession } from "../session/useMapSession";

export type MapScreenAccountInput = {
  analytics: ReturnType<typeof useAnalytics>;
  auth?: ReturnType<typeof useAuth>;
  clerkUser?: ReturnType<typeof useUser>["user"] | null;
  // Who was signed in last time, until Clerk answers (AuthGate.tsx).
  memberSnapshot?: MemberSnapshot | null;
  demo: boolean;
  guest: boolean;
  hideOfficialPosts: boolean;
  // The map's own posts never reach the cached list.
  isMapOnlySpot: (id: string) => boolean;
  // What the list on screen is the list of (feedLoad.ts).
  keptList: RefObject<KeptListTag>;
  language: AppLanguage;
  onRequireAuth?: (reason: string, notice?: string) => void;
  onSignInAvatarCopied: (avatarUrl: string) => void;
  setSnack: (message: string) => void;
  t: (typeof COPY)[AppLanguage];
};

// Who is using the map: the signed-in person, a guest or the demo, with the
// API session, the cached posts of that person and the rules step.
export function useMapScreenAccount({ analytics, auth, clerkUser, demo, guest, hideOfficialPosts, isMapOnlySpot, keptList, language, memberSnapshot, onRequireAuth, onSignInAvatarCopied, setSnack, t }: MapScreenAccountInput) {
  const user = clerkUser ?? memberSnapshot ?? null;
  const userName = demo ? t.me : (user?.fullName ?? user?.firstName ?? t.me);
  const signInImageUrl = demo || !user?.hasImage ? null : user.imageUrl;
  const currentUserId = demo ? "demo-user" : (user?.id ?? "");
  const cacheUserId = auth?.userId ?? currentUserId;
  const spotCacheScope = spotCacheScopeFor(demo ? "demo" : guest ? "guest" : `user:${cacheUserId}`, hideOfficialPosts);
  const scopedSpotCacheStoreKey = spotCacheStoreKey(spotCacheScope);
  const readSpotCache = useCallback(() => readStoredSpotCache(spotCacheScope), [spotCacheScope]);
  const writeSpotCache = useCallback(
    async (items: Spot[]) => {
      const shown = keptList.current;
      if (!shown.keep) return;
      await writeStoredSpotCache(items.filter((spot) => !isMapOnlySpot(spot.id)), spotCacheScope, shown.area);
    },
    [isMapOnlySpot, keptList, spotCacheScope],
  );
  const requireAuthWithNotice = useMemo(() => onRequireAuth && ((reason: string) => onRequireAuth(reason, t.signInActionNotice)), [onRequireAuth, t.signInActionNotice]);
  const showAccountRestriction = useAccountRestrictionDialog({ language, alert: (title, message, buttons) => UiAlert.alert(title, message, buttons), openUrl: (url) => void Linking.openURL(url).catch(() => undefined) });
  const session = useMapSession({ apiUrl: API_URL, demo, guest, getToken: auth?.getToken, capture: analytics.capture, onRequireAuth: requireAuthWithNotice, onAccountRestricted: showAccountRestriction, setSnack, signInRequiredMessage: t.signInRequired });
  const legalGate = useLegalGate({ analytics, api: session.api, currentUserId, demo, language, onSignInAvatarCopied, profileName: demo ? null : (user?.fullName ?? user?.firstName ?? null), readOnlyGuest: session.readOnlyGuest, requireAuth: session.requireAuth, setSnack, signInImageUrl, t });
  return { currentUserId, legalGate, readSpotCache, scopedSpotCacheStoreKey, session, signInImageUrl, userName, writeSpotCache };
}
