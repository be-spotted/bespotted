import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard } from "react-native";

import type {
  AppLanguage,
  Reply,
  SpotWithMetrics,
} from "../../app/types";
import { COPY } from "../../i18n/copy";
import type { AnalyticsProperties } from "../../lib/analytics";
import type { BespottedApi } from "../../lib/api/client";
import { DEMO_REPLIES_STORE } from "../../lib/config";
import { sampleReplies } from "./demoData";
import {
  isLocalOnlySpot,
  isLocalReply,
  mergeReplies,
} from "./storage";
import {
  createReplyPaginationState,
  cursorForReplyPage,
  hasMoreReplyRoots,
  mergeReplyPages,
  REPLY_ROOT_PAGE_SIZE,
  type ReplyPaginationState,
} from "./replyPagination";
import { firstReplyPage, prefetchReplies } from "./replyPrefetch";

type AppCopy = (typeof COPY)[AppLanguage];
type StateSetter<T> = React.Dispatch<React.SetStateAction<T>>;

type RepliesPaginationOptions = {
  api: BespottedApi;
  demo: boolean;
  readOnlyGuest: boolean;
  replying: SpotWithMetrics | null;
  setReplies: StateSetter<Reply[]>;
  setReplyTarget: StateSetter<Reply | null>;
  setReplying: StateSetter<SpotWithMetrics | null>;
  setSnack: StateSetter<string>;
  t: AppCopy;
  track: (event: string, properties?: AnalyticsProperties) => void;
};

export function useRepliesPagination({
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
}: RepliesPaginationOptions) {
  const [replyPagination, setReplyPagination] =
    useState<ReplyPaginationState>(() => createReplyPaginationState(false));
  const [repliesLoading, setRepliesLoading] = useState(false);
  const [repliesLoadingMore, setRepliesLoadingMore] = useState(false);
  // The first page failed with nothing to show: the list says so in its place.
  const [repliesLoadFailed, setRepliesLoadFailed] = useState(false);
  const paginationRef = useRef(replyPagination);
  const activeSpotIdRef = useRef<string | null>(null);
  const loadMoreInFlightRef = useRef(false);
  const requestIdRef = useRef(0);

  const updatePagination = useCallback((next: ReplyPaginationState) => {
    paginationRef.current = next;
    setReplyPagination(next);
  }, []);

  const resetRequest = useCallback(
    (spotId: string | null, hasMore: boolean) => {
      requestIdRef.current += 1;
      activeSpotIdRef.current = spotId;
      loadMoreInFlightRef.current = false;
      setRepliesLoading(false);
      setRepliesLoadingMore(false);
      setRepliesLoadFailed(false);
      updatePagination(createReplyPaginationState(hasMore));
      return requestIdRef.current;
    },
    [updatePagination],
  );

  const writeLocalRepliesForSpot = useCallback(
    async (spotId: string, spotReplies: Reply[]) => {
      try {
        const saved = await AsyncStorage.getItem(DEMO_REPLIES_STORE);
        const parsed: unknown = saved ? JSON.parse(saved) : [];
        const all = Array.isArray(parsed) ? (parsed as Reply[]) : [];
        const preserved = all.filter((reply) => reply.spotId !== spotId);
        const localForSpot = mergeReplies(spotReplies).filter(isLocalReply);
        await AsyncStorage.setItem(
          DEMO_REPLIES_STORE,
          JSON.stringify([...preserved, ...localForSpot]),
        );
      } catch {}
    },
    [],
  );

  const loadReplyPage = useCallback(
    async (spotId: string, append: boolean, fallbackHasRows: boolean) => {
      if (
        append &&
        (loadMoreInFlightRef.current || !paginationRef.current.hasMore)
      ) {
        return;
      }
      if (append) {
        loadMoreInFlightRef.current = true;
        setRepliesLoadingMore(true);
      } else {
        setRepliesLoading(true);
      }

      const requestId = requestIdRef.current;
      const cursor = append ? paginationRef.current.cursor : null;
      const requestIsCurrent = () =>
        requestId === requestIdRef.current &&
        activeSpotIdRef.current === spotId;

      try {
        const rawPage = append
          ? await api.spots.replies(
              spotId,
              { cursor, limit: REPLY_ROOT_PAGE_SIZE },
              { guest: readOnlyGuest },
            )
          : await firstReplyPage(api, spotId, readOnlyGuest);
        if (!requestIsCurrent()) return;
        setReplies((current) =>
          mergeReplies(mergeReplyPages(current, rawPage)),
        );
        const nextCursor = cursorForReplyPage(rawPage);
        updatePagination({
          cursor: nextCursor,
          hasMore: hasMoreReplyRoots(rawPage) && !!nextCursor,
        });
      } catch {
        if (!requestIsCurrent()) return;
        if (append) {
          setSnack(t.repliesLoadMoreFailed);
        } else {
          updatePagination(createReplyPaginationState(false));
          if (!fallbackHasRows) {
            setRepliesLoadFailed(true);
            setSnack(t.repliesLoadFailed);
          }
        }
      } finally {
        if (requestIsCurrent()) {
          if (append) {
            loadMoreInFlightRef.current = false;
            setRepliesLoadingMore(false);
          } else {
            setRepliesLoading(false);
          }
        }
      }
    },
    [
      api,
      readOnlyGuest,
      setReplies,
      setSnack,
      t.repliesLoadFailed,
      t.repliesLoadMoreFailed,
      updatePagination,
    ],
  );

  const openReplies = useCallback(
    async (spot: SpotWithMetrics) => {
      track("replies_opened", {
        local_only: isLocalOnlySpot(spot),
        replies_count: spot.repliesCount ?? 0,
      });
      const requestId = resetRequest(spot.id, true);
      // The first page is asked for while the device's own replies are read.
      const remote = !demo && !isLocalOnlySpot(spot);
      if (remote) prefetchReplies(api, spot.id, readOnlyGuest);
      setReplies([]);
      setRepliesLoading(true);
      setReplying(spot);
      setReplyTarget(null);

      let localThread: Reply[] = [];
      try {
        const saved = await AsyncStorage.getItem(DEMO_REPLIES_STORE);
        const parsed: unknown = saved ? JSON.parse(saved) : [];
        const localReplies = Array.isArray(parsed) ? (parsed as Reply[]) : [];
        localThread = mergeReplies([
          ...sampleReplies.filter((reply) => reply.spotId === spot.id),
          ...localReplies.filter((reply) => reply.spotId === spot.id),
        ]);
      } catch {}
      if (
        requestId !== requestIdRef.current ||
        activeSpotIdRef.current !== spot.id
      ) {
        return;
      }
      // The thread was emptied above; an empty one changes nothing.
      if (localThread.length) setReplies(localThread);

      if (!remote) {
        updatePagination(createReplyPaginationState(false));
        setRepliesLoading(false);
        return;
      }
      await loadReplyPage(spot.id, false, localThread.length > 0);
    },
    [
      api,
      demo,
      loadReplyPage,
      readOnlyGuest,
      resetRequest,
      setReplies,
      setReplyTarget,
      setReplying,
      track,
      updatePagination,
    ],
  );

  const closeReplies = useCallback(() => {
    Keyboard.dismiss();
    resetRequest(null, false);
    setReplies([]);
    setReplying(null);
    setReplyTarget(null);
  }, [resetRequest, setReplies, setReplyTarget, setReplying]);

  const loadMoreReplies = useCallback(() => {
    if (!replying || repliesLoading || repliesLoadingMore) return;
    void loadReplyPage(replying.id, true, true);
  }, [loadReplyPage, repliesLoading, repliesLoadingMore, replying]);

  const isReplySpotActive = useCallback(
    (spotId: string) => activeSpotIdRef.current === spotId,
    [],
  );

  useEffect(() => {
    const spotId = replying?.id ?? null;
    if (spotId === activeSpotIdRef.current) return;
    resetRequest(spotId, Boolean(spotId));
    setReplies([]);
  }, [replying?.id, resetRequest, setReplies]);

  useEffect(
    () => () => {
      requestIdRef.current += 1;
      activeSpotIdRef.current = null;
    },
    [],
  );

  return {
    closeReplies,
    isReplySpotActive,
    loadMoreReplies,
    openReplies,
    repliesLoadFailed,
    repliesLoading,
    repliesLoadingMore,
    replyPagination,
    writeLocalRepliesForSpot,
  };
}
