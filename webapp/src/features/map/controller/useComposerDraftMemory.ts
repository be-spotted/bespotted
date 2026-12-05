import { useEffect, useRef } from "react";

import { keptDraftOf, parseKeptDraft, restoreKeptDraft } from "@shared/features/spots/keptDraft";

import type { MessagesCtx } from "./useMessagesController";

const KEY = "bespotted.composerDraft";

const readKept = () => {
  try {
    return parseKeptDraft(JSON.parse(window.sessionStorage.getItem(KEY) ?? "null"));
  } catch {
    return null;
  }
};

const writeKept = (kept: string | null) => {
  try {
    if (kept) window.sessionStorage.setItem(KEY, kept);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage can be full or blocked; the draft then lives only in memory.
  }
};

type DraftMemoryCtx = Pick<
  MessagesCtx,
  | "composer"
  | "draft"
  | "editingSpot"
  | "isDraftDirty"
  | "legalAcceptedAt"
  | "readOnlyGuest"
  | "setCaption"
  | "setIsAnonymous"
  | "setIsMeetup"
  | "setMeetupAt"
  | "setMeetupStartsAt"
  | "setPublishAt"
  | "setSpotTtlHours"
  | "setSpotVisibility"
  | "setTopics"
> & { startPlacingAt: (place: [number, number] | null) => void };

// A phone browser low on memory can drop the tab while the camera is open,
// so a new post's text, place and options are kept for this tab and put back
// after the reload. Pictures cannot be kept: their files are gone with it.
export function useComposerDraftMemory(c: DraftMemoryCtx) {
  const wasOpen = useRef(false);
  const restored = useRef(false);
  const kept = c.composer && !c.editingSpot && c.isDraftDirty ? JSON.stringify(keptDraftOf(c.draft)) : null;

  // Publishing or discarding closes the composer and forgets the draft; a
  // load that starts closed keeps it for the restore below.
  useEffect(() => {
    if (kept || c.composer || wasOpen.current) writeKept(kept);
    wasOpen.current = c.composer;
  }, [kept, c.composer]);

  const ready = !c.readOnlyGuest && !!c.legalAcceptedAt;
  const latest = useRef(c);
  latest.current = c;
  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    const draft = readKept();
    const s = latest.current;
    if (!draft || s.composer) return;
    restoreKeptDraft(s, draft);
  }, [ready]);
}
