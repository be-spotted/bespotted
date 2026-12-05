import { useState, type Dispatch, type SetStateAction } from "react";

import type {
  AppLanguage,
  Reply,
  Spot,
  SpotWithMetrics,
} from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { userErrorMessage } from "../../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../../lib/api/client";
import { isLocalOnlySpot, isLocalReply, normalizeReply } from "../../spots/storage";
import type { MapAlert } from "../composer/useSpotRemoval";
import { REPLY_COPY } from "./replyCopy";
import {
  withEditedReply,
  withoutReplySubtree,
  withRepliesCountDelta,
} from "./replyLogic";

type StateSetter<T> = Dispatch<SetStateAction<T>>;

export type ReplyOwnerActionsInput = {
  alert: MapAlert;
  api: BespottedApi;
  canInteract: (reason: string) => boolean;
  demo: boolean;
  language: AppLanguage;
  replies: Reply[];
  replying: SpotWithMetrics | null;
  setReplies: StateSetter<Reply[]>;
  setReplyBody: StateSetter<string>;
  setReplyTarget: StateSetter<Reply | null>;
  setReplying: StateSetter<SpotWithMetrics | null>;
  setSelected: StateSetter<SpotWithMetrics | null>;
  setSnack: StateSetter<string>;
  setSpots: StateSetter<Spot[]>;
  t: (typeof COPY)[AppLanguage];
  writeLocalRepliesForSpot: (spotId: string, replies: Reply[]) => Promise<void>;
  writeSpotCache: (spots: Spot[]) => Promise<void>;
};

// Edit and delete for the author of a reply. Editing borrows the reply
// composer: the text goes into the draft and the next send saves it.
export function useReplyOwnerActions({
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
}: ReplyOwnerActionsInput) {
  const replyCopy = REPLY_COPY[language];
  const [editing, setEditing] = useState<Reply | null>(null);
  const editingReply = editing && replying?.id === editing.spotId ? editing : null;

  const isLocal = (reply: Reply) =>
    demo || !replying || isLocalOnlySpot(replying) || isLocalReply(reply);

  const startReplyEdit = (reply: Reply) => {
    if (!canInteract("reply")) return;
    setReplyTarget(null);
    setReplyBody(reply.body);
    setEditing(reply);
  };

  const resetReplyEdit = () => setEditing(null);

  const cancelReplyEdit = () => {
    setEditing(null);
    setReplyBody("");
  };

  // Answering someone ends an open edit, so its text is never sent as the answer.
  const startReplyTo = (reply: Reply) => {
    if (editingReply) cancelReplyEdit();
    setReplyTarget(reply);
  };

  const saveReplyEdit = async (reply: Reply, body: string) => {
    if (body === reply.body) return cancelReplyEdit();
    try {
      const edited = isLocal(reply)
        ? { ...reply, body, editedAt: new Date().toISOString() }
        : normalizeReply(await api.spots.updateReply(reply.id, body));
      if (isLocal(reply)) {
        await writeLocalRepliesForSpot(reply.spotId, withEditedReply(replies, edited));
      }
      setReplies((current) => withEditedReply(current, edited));
      setEditing((current) => (current?.id === reply.id ? null : current));
      setReplyBody((current) => (current.trim() === body ? "" : current));
    } catch (error: unknown) {
      setSnack(userErrorMessage(error, replyCopy.editFailed, language));
    }
  };

  const deleteReply = async (reply: Reply) => {
    const removed = replies.length - withoutReplySubtree(replies, reply.id).length;
    try {
      if (isLocal(reply)) {
        await writeLocalRepliesForSpot(reply.spotId, withoutReplySubtree(replies, reply.id));
      } else {
        await api.spots.removeReply(reply.id);
      }
    } catch (error: unknown) {
      return setSnack(userErrorMessage(error, replyCopy.deleteFailed, language));
    }
    const gone = (item: Reply | null) =>
      !!item && (item.id === reply.id || item.parentReplyId === reply.id);
    setReplies((current) => withoutReplySubtree(current, reply.id));
    setReplyTarget((current) => (gone(current) ? null : current));
    if (gone(editing)) cancelReplyEdit();
    setSpots((prev) => {
      const next = prev.map((spot) =>
        spot.id === reply.spotId ? withRepliesCountDelta(spot, -removed) : spot,
      );
      void writeSpotCache(next);
      return next;
    });
    setReplying((prev) =>
      prev?.id === reply.spotId ? withRepliesCountDelta(prev, -removed) : prev,
    );
    setSelected((prev) =>
      prev?.id === reply.spotId ? withRepliesCountDelta(prev, -removed) : prev,
    );
    setSnack(replyCopy.deleted);
  };

  const confirmDeleteReply = (reply: Reply) => {
    if (!canInteract("reply")) return;
    alert(replyCopy.deleteConfirmTitle, replyCopy.deleteConfirmBody, [
      { text: t.cancel, style: "cancel" },
      {
        text: replyCopy.delete,
        style: "destructive",
        onPress: () => void deleteReply(reply),
      },
    ]);
  };

  return {
    cancelReplyEdit,
    confirmDeleteReply,
    editingReply,
    replyCopy,
    resetReplyEdit,
    saveReplyEdit,
    startReplyEdit,
    startReplyTo,
  };
}
