import { useCallback, useRef, type Dispatch, type SetStateAction } from "react";
import { Keyboard } from "react-native";

import type {
  AppLanguage,
  Reply,
  Spot,
  SpotWithMetrics,
} from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { userErrorMessage } from "../../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../../lib/api/client";
import {
  isLocalOnlySpot,
  isLocalReply,
  mergeReplies,
  normalizeReply,
} from "../../spots/storage";
import { isNewById } from "../../spots/submitGuard";
import { useRepliesPagination } from "../../spots/useRepliesPagination";
import { useSubmitGuard } from "../../spots/useSubmitGuard";
import type { MapAlert } from "../composer/useSpotRemoval";
import { MAP_COPY } from "../mapCopy";
import type { TrackEvent } from "../session/useMapSession";
import {
  REPLY_ATTEMPT_COOLDOWN_MS,
  replyDraftAfterSend,
  replyLikeToggle,
  replyParentId,
  withRepliesCountDelta,
  withReplyLike,
} from "./replyLogic";
import { useReplyOwnerActions } from "./useReplyOwnerActions";
import { useStableCallback } from "../../../lib/useStableCallback";

type StateSetter<T> = Dispatch<SetStateAction<T>>;

export type RepliesInput = {
  alert: MapAlert;
  api: BespottedApi;
  canInteract: (reason: string) => boolean;
  currentUserId: string;
  demo: boolean;
  dismissSpotDetail: () => void;
  effectiveUserAvatar: string | null | undefined;
  language: AppLanguage;
  lastReplyAttemptRef: { current: number };
  openSpotDetail: (spot: SpotWithMetrics) => void;
  readOnlyGuest: boolean;
  replies: Reply[];
  replyBody: string;
  replyTarget: Reply | null;
  replying: SpotWithMetrics | null;
  setReplies: StateSetter<Reply[]>;
  setReplyBody: StateSetter<string>;
  setReplyTarget: StateSetter<Reply | null>;
  setReplying: StateSetter<SpotWithMetrics | null>;
  setSelected: StateSetter<SpotWithMetrics | null>;
  setSnack: StateSetter<string>;
  setSpots: StateSetter<Spot[]>;
  t: (typeof COPY)[AppLanguage];
  track: TrackEvent;
  userName: string;
  writeSpotCache: (spots: Spot[]) => Promise<void>;
};

export function useReplies({
  alert,
  api,
  canInteract,
  currentUserId,
  demo,
  dismissSpotDetail,
  effectiveUserAvatar,
  language,
  lastReplyAttemptRef,
  openSpotDetail,
  readOnlyGuest,
  replies,
  replyBody,
  replyTarget,
  replying,
  setReplies,
  setReplyBody,
  setReplyTarget,
  setReplying,
  setSelected,
  setSnack,
  setSpots,
  t,
  track,
  userName,
  writeSpotCache,
}: RepliesInput) {
  const copy = MAP_COPY[language];
  const {
    closeReplies,
    isReplySpotActive,
    loadMoreReplies,
    openReplies: loadRepliesForSpot,
    repliesLoadFailed,
    repliesLoading,
    repliesLoadingMore,
    replyPagination,
    writeLocalRepliesForSpot,
  } = useRepliesPagination({
    api,
    demo,
    readOnlyGuest,
    replying,
    setReplies,
    setReplyTarget,
    setReplying,
    setSnack,
    t,
    track,
  });

  const closeSpotDetail = useCallback(() => {
    closeReplies();
    dismissSpotDetail();
  }, [closeReplies, dismissSpotDetail]);

  const ownerActions = useReplyOwnerActions({
    alert,
    api,
    canInteract,
    demo,
    language,
    replies,
    replying,
    setReplies,
    setReplyBody,
    setReplyTarget,
    setReplying,
    setSelected,
    setSnack,
    setSpots,
    t,
    writeLocalRepliesForSpot,
    writeSpotCache,
  });
  const { editingReply, resetReplyEdit, saveReplyEdit } = ownerActions;

  const draftSpotIdRef = useRef<string | null>(null);
  const openReplies = useStableCallback((spot: SpotWithMetrics) => {
    if (draftSpotIdRef.current !== spot.id) {
      setReplyBody("");
      resetReplyEdit();
    }
    draftSpotIdRef.current = spot.id;
    setSelected(spot);
    return loadRepliesForSpot(spot);
  });

  // A post and its replies open in one render.
  const openPost = useStableCallback((spot: SpotWithMetrics) => {
    openSpotDetail(spot);
    void openReplies(spot);
  });

  const replyGuard = useSubmitGuard();

  const sendReplyOnce = async () => {
    if (!canInteract("reply")) return;
    const body = replyBody.trim();
    if (!replying || !body) return;
    const replySpot = replying;
    Keyboard.dismiss();
    if (editingReply) return saveReplyEdit(editingReply, body);
    const now = Date.now();
    if (now - lastReplyAttemptRef.current < REPLY_ATTEMPT_COOLDOWN_MS) {
      return setSnack(copy.replyTooSoon);
    }
    lastReplyAttemptRef.current = now;
    const parentReplyId = replyParentId(replyTarget);
    const localReply = (): Reply => ({
      id: `local-reply-${Date.now()}`,
      spotId: replySpot.id,
      parentReplyId,
      authorId: currentUserId || "local-user",
      authorName: userName,
      authorAvatar: effectiveUserAvatar,
      body,
      createdAt: new Date().toISOString(),
      likesCount: 0,
      liked: false,
    });
    try {
      let reply: Reply;
      const shouldPersistLocal = demo || isLocalOnlySpot(replySpot);
      if (shouldPersistLocal) {
        reply = localReply();
      } else {
        reply = await api.spots.createReply(replySpot.id, {
          body,
          authorName: userName,
          parentReplyId,
        });
      }
      const normalizedReply = normalizeReply(reply);
      const countDelta = isNewById(replies, normalizedReply) ? 1 : 0;
      setReplyBody((current) => replyDraftAfterSend(current, body));
      if (shouldPersistLocal) {
        await writeLocalRepliesForSpot(
          replySpot.id,
          mergeReplies([...replies, normalizedReply]),
        );
      }
      setSpots((prev) => {
        const next = prev.map((s) =>
          s.id === replySpot.id ? withRepliesCountDelta(s, countDelta) : s,
        );
        void writeSpotCache(next);
        return next;
      });
      setReplying((prev) =>
        prev?.id === replySpot.id
          ? withRepliesCountDelta(prev, countDelta)
          : prev,
      );
      setSelected((prev) =>
        prev?.id === replySpot.id
          ? withRepliesCountDelta(prev, countDelta)
          : prev,
      );
      if (countDelta) {
        track("reply_sent", {
          local_only: shouldPersistLocal,
          body_length: reply.body.length,
          nested: !!parentReplyId,
        });
      }
      if (isReplySpotActive(replySpot.id)) {
        setReplies((current) => mergeReplies([...current, normalizedReply]));
        setReplyTarget(null);
      }
    } catch (error: unknown) {
      lastReplyAttemptRef.current = 0;
      setSnack(userErrorMessage(error, copy.replySendFailed, language));
    }
  };

  const sendReply = async () => {
    await replyGuard.run(sendReplyOnce);
  };

  const toggleReplyLike = async (reply: Reply) => {
    if (reply.authorId === currentUserId) return;
    if (!canInteract("reply_like")) return;
    const { previousLiked, previousCount, optimisticLiked, optimisticCount } =
      replyLikeToggle(reply);
    const apply = (liked: boolean, likesCount: number) => {
      setReplies((current) =>
        withReplyLike(current, reply.id, liked, likesCount),
      );
    };
    apply(optimisticLiked, optimisticCount);
    const localOnly =
      demo || !replying || isLocalOnlySpot(replying) || isLocalReply(reply);
    track("reply_like_toggled", {
      liked: optimisticLiked,
      local_only: localOnly,
      nested: !!reply.parentReplyId,
    });
    if (localOnly) {
      await writeLocalRepliesForSpot(
        reply.spotId,
        withReplyLike(replies, reply.id, optimisticLiked, optimisticCount),
      );
      return;
    }
    try {
      const result = await api.spots.toggleReplyLike(reply.id);
      apply(result.liked, result.likesCount);
    } catch {
      apply(previousLiked, previousCount);
      setSnack(copy.replyLikeFailed);
    }
  };

  return {
    cancelReplyEdit: ownerActions.cancelReplyEdit,
    closeReplies,
    closeSpotDetail,
    confirmDeleteReply: ownerActions.confirmDeleteReply,
    editingReply,
    loadMoreReplies,
    openReplies,
    openSpotDetail: openPost,
    repliesLoadFailed,
    repliesLoading,
    repliesLoadingMore,
    replyCopy: ownerActions.replyCopy,
    replyPagination,
    replySending: replyGuard.busy,
    sendReply,
    startReplyEdit: ownerActions.startReplyEdit,
    startReplyTo: ownerActions.startReplyTo,
    toggleReplyLike,
  };
}
