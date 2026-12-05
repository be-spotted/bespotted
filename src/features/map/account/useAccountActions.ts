import AsyncStorage from "@react-native-async-storage/async-storage";

import type {
  AppLanguage,
  FeedSheetLevel,
  Reply,
  Spot,
  SpotWithMetrics,
  UserProfile,
} from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { userErrorMessage } from "../../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../../lib/api/client";
import type { DirectMessage } from "../../../lib/api/messagesApi";
import type { ReportTargetType } from "../../../lib/api/types";
import {
  LEGAL_ACCEPTANCE_STORE,
  PENDING_SPOT_DELETES_STORE,
  SPOTS_CACHE_STORE,
  legalAcceptanceStoreKey,
} from "../../../lib/configConstants";
import { MESSAGES_COPY } from "../../messages/messagesCopy";
import { useReportComposer } from "../../moderation/useReportComposer";
import { profileCacheStoreKey, recentProfilesStoreKey } from "../../profile/profileCache";
import { isLocalOnlySpot, pendingSpotDeletesStoreKey, spotCacheScopeFor, spotCacheStoreKey } from "../../spots/storage";
import { MAP_COPY } from "../mapCopy";
import type { TrackEvent } from "../session/useMapSession";
import type { OpenChoice } from "../view/useChoiceSheet";

type AlertButton = { text: string; style?: "cancel" | "destructive"; onPress?: () => void };
type StateSetter<T> = (value: T | ((previous: T) => T)) => void;

export type AccountActionsInput = {
  alert: (
    title: string,
    message: string,
    buttons: AlertButton[],
    options?: { cancelable: boolean },
  ) => void;
  /** For a result shown while signing out, which on web reloads the page. */
  alertAcrossSignOut?: (title: string, message: string) => void;
  api: BespottedApi;
  canInteract: (reason: string) => boolean;
  clerk?: { signOut: () => Promise<unknown> } | null;
  clerkUser?: { delete: () => Promise<unknown> } | null;
  currentUserId: string;
  /** Null when the person closed the share sheet without sending it. */
  deliverExport: (json: string) => Promise<string | null>;
  demo: boolean;
  language: AppLanguage;
  loadSpots: () => unknown;
  openChoice: OpenChoice;
  refreshProfile: (userId: string) => Promise<void>;
  requireAuth: (reason: string) => boolean;
  replying: SpotWithMetrics | null;
  scopedSpotCacheStoreKey: string;
  selected: SpotWithMetrics | null;
  setLegalAcceptedAt: (acceptedAt: string | null) => void;
  setProfileOpen: (open: boolean) => void;
  setReplying: (spot: null) => void;
  setSelected: (spot: null) => void;
  setSnack: (message: string) => void;
  setSpots: StateSetter<Spot[]>;
  setViewingProfile: StateSetter<UserProfile | null>;
  snapFeedSheet: (level: FeedSheetLevel) => void;
  t: (typeof COPY)[AppLanguage];
  track: TrackEvent;
};

export function useAccountActions({
  alert,
  alertAcrossSignOut,
  api,
  canInteract,
  clerk,
  clerkUser,
  currentUserId,
  deliverExport,
  demo,
  language,
  loadSpots,
  openChoice,
  refreshProfile,
  replying,
  requireAuth,
  scopedSpotCacheStoreKey,
  selected,
  setLegalAcceptedAt,
  setProfileOpen,
  setReplying,
  setSelected,
  setSnack,
  setSpots,
  setViewingProfile,
  snapFeedSheet,
  t,
  track,
}: AccountActionsInput) {
  const copy = MAP_COPY[language];
  const report = useReportComposer({ api, setSnack, t, track });

  const exportAccountData = async () => {
    if (requireAuth("data_export")) return;
    if (demo) return setSnack(t.exportUnavailable);
    try {
      const message = await deliverExport(JSON.stringify(await api.users.exportMe(), null, 2));
      if (message) setSnack(message);
    } catch (error) {
      setSnack(userErrorMessage(error, copy.exportFailed, language));
    }
  };

  // Deletes everything after the person confirmed. The web asks for a typed
  // confirmation first; the app confirms with deleteAccountData's alert.
  const performAccountDeletion = async () => {
    if (requireAuth("data_delete")) return;
    if (demo) return setSnack(t.deleteUnavailable);
    try {
      const deletion = await api.users.deleteMe();
      await AsyncStorage.multiRemove([
        legalAcceptanceStoreKey(currentUserId),
        LEGAL_ACCEPTANCE_STORE,
        SPOTS_CACHE_STORE,
        scopedSpotCacheStoreKey,
        spotCacheStoreKey(`user:${currentUserId}`),
        spotCacheStoreKey(spotCacheScopeFor(`user:${currentUserId}`, true)),
        pendingSpotDeletesStoreKey(`user:${currentUserId}`),
        PENDING_SPOT_DELETES_STORE,
        profileCacheStoreKey(currentUserId),
        recentProfilesStoreKey(currentUserId),
      ]);
      setLegalAcceptedAt(null);
      setSpots([]);
      setSelected(null);
      const requiresDeviceIdentityDeletion =
        deletion.identityDeletionRequiredOnDevice ??
        deletion.identityDeletionPending === undefined;
      let identityDeleted = true;
      if (requiresDeviceIdentityDeletion) {
        try {
          if (!clerkUser) throw new Error("Missing Clerk user");
          await clerkUser.delete();
        } catch {
          identityDeleted = false;
        }
      }
      const result = !identityDeleted
        ? t.deleteIdentityFailed
        : deletion.identityDeletionPending
          ? t.deletePending
          : t.deleteComplete;
      // A global alert, not a snack: signing out replaces this screen.
      if (alertAcrossSignOut) alertAcrossSignOut(t.deleteAccountData, result);
      else alert(t.deleteAccountData, result, [{ text: "OK" }]);
      // A session left signed in would recreate the account on its next request.
      await clerk?.signOut().catch(() => undefined);
    } catch (error) {
      setSnack(userErrorMessage(error, copy.deleteFailed, language));
    }
  };

  const deleteAccountData = async () => {
    if (requireAuth("data_delete")) return;
    if (demo) return setSnack(t.deleteUnavailable);
    alert(t.deleteConfirmTitle, t.deleteConfirmBody, [
      { text: t.cancel, style: "cancel" },
      { text: t.deleteAccountData, style: "destructive", onPress: performAccountDeletion },
    ]);
  };

  const submitBlock = async (userId: string, isBlocked: boolean) => {
    try {
      await api.users.setBlocked(userId, !isBlocked);
      setSpots((prev) => prev.filter((item) => item.authorId !== userId));
      setViewingProfile((prev) =>
        prev ? { ...prev, isBlocked: !isBlocked, isFollowing: false, followsYou: false } : null,
      );
      await refreshProfile(userId);
      setProfileOpen(false);
      if (!isBlocked && (selected?.authorId === userId || replying?.authorId === userId)) {
        setReplying(null);
        setSelected(null);
        snapFeedSheet("peek");
      }
      void loadSpots();
      track("profile_block_toggled", { blocked: !isBlocked });
      setSnack(isBlocked ? copy.userUnblocked : copy.userBlocked);
    } catch {
      setSnack(copy.blockFailed);
    }
  };

  const blockProfile = async (userId: string, isBlocked: boolean) => {
    if (!canInteract("block")) return;
    if (demo) return setSnack(copy.blockNeedsLogin);
    if (isBlocked) return submitBlock(userId, isBlocked);
    alert(t.blockConfirmTitle, t.blockConfirmBody, [
      { text: t.cancel, style: "cancel" },
      {
        text: t.blockProfile,
        style: "destructive",
        onPress: () => void submitBlock(userId, isBlocked),
      },
    ]);
  };

  const askReportTarget = (
    targetType: ReportTargetType,
    targetId: string,
    title: string,
    properties: Record<string, boolean | string | number> = {},
  ) => {
    if (!canInteract("report")) return;
    if (demo) return setSnack(copy.reportNeedsLogin);
    track("content_report_started", { target_type: targetType, ...properties });
    const reasons = [
      t.reportReasonChildSafety,
      t.reportReasonIllegal,
      t.reportReasonSpam,
      t.reportReasonAbuse,
      t.reportReasonFalse,
      t.reportReasonPrivacy,
      t.reportReasonOther,
    ];
    openChoice({
      title,
      message: t.reportChooseReason,
      options: reasons.map((reason) => ({
        label: reason,
        onPress: () =>
          report.openReport({
            targetType,
            targetId,
            title,
            reason,
            illegal: reason === t.reportReasonIllegal,
            properties,
          }),
      })),
    });
  };

  return {
    ...report,
    askProfileReport: (profile: UserProfile) => askReportTarget("user", profile.id, t.reportUser),
    askReplyReport: (reply: Reply) => askReportTarget("reply", reply.id, t.reportReply),
    askMessageReport: (message: DirectMessage) =>
      askReportTarget("message", message.id, MESSAGES_COPY[language].reportMessage),
    askReport: (spot: Spot) =>
      askReportTarget("spot", spot.id, t.reportPost, { local_only: isLocalOnlySpot(spot) }),
    blockProfile,
    deleteAccountData,
    performAccountDeletion,
    exportAccountData,
  };
}
