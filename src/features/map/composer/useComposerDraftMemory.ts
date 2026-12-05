import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import {
  keptDraftOf,
  parseKeptDraft,
  restoreKeptDraft,
  type KeptDraft,
  type KeptDraftSetters,
} from "../../spots/keptDraft";
import type { SpotDraft } from "../../spots/useSpotDraft";

export const COMPOSER_DRAFT_STORE = "bespotted.composer.draft.v1";
// A draft older than a day is from another moment, not an interrupted one.
export const COMPOSER_DRAFT_KEEP_MS = 24 * 60 * 60 * 1000;

type Stored = { userId: string; savedAt: number; draft: KeptDraft };

export type ComposerDraftMemoryInput = KeptDraftSetters & {
  composer: boolean;
  currentUserId: string;
  draft: SpotDraft;
  editingSpot: unknown;
  isDraftDirty: boolean;
  legalAcceptedAt: string | null;
  readOnlyGuest: boolean;
};

const ignore = () => undefined;

export const readStoredDraft = (raw: string | null, userId: string, now: number): KeptDraft | null => {
  try {
    const stored = JSON.parse(raw ?? "null") as Partial<Stored> | null;
    if (!stored || stored.userId !== userId) return null;
    if (typeof stored.savedAt !== "number" || now - stored.savedAt > COMPOSER_DRAFT_KEEP_MS) return null;
    return parseKeptDraft(stored.draft);
  } catch {
    return null;
  }
};

// Android can end the app while the camera or another app is in front, and a
// new post's text, place and options must survive that (webapp
// useComposerDraftMemory keeps them for the tab). The draft is written only
// when the app leaves the screen, so typing costs no storage writes, and it is
// put back once after the next start.
export function useComposerDraftMemory(c: ComposerDraftMemoryInput) {
  const kept = c.composer && !c.editingSpot && c.isDraftDirty ? keptDraftOf(c.draft) : null;
  const latest = useRef(c);
  latest.current = c;
  const keptRef = useRef(kept);
  keptRef.current = kept;
  const restored = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") return;
      const draft = keptRef.current;
      const userId = latest.current.currentUserId;
      // A stored draft waits for its restore; nothing here may drop it first.
      if (!draft && !restored.current) return;
      const stored: Stored | null = draft && userId ? { userId, savedAt: Date.now(), draft } : null;
      const write = stored
        ? AsyncStorage.setItem(COMPOSER_DRAFT_STORE, JSON.stringify(stored))
        : AsyncStorage.removeItem(COMPOSER_DRAFT_STORE);
      void write.catch(ignore);
    });
    return () => subscription.remove();
  }, []);

  // Publishing or discarding closes the composer and forgets the draft.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !c.composer) void AsyncStorage.removeItem(COMPOSER_DRAFT_STORE).catch(ignore);
    wasOpen.current = c.composer;
  }, [c.composer]);

  const ready = !c.readOnlyGuest && !!c.legalAcceptedAt && !!c.currentUserId;
  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    void (async () => {
      const raw = await AsyncStorage.getItem(COMPOSER_DRAFT_STORE).catch(() => null);
      const s = latest.current;
      const draft = readStoredDraft(raw, s.currentUserId, Date.now());
      if (!draft || s.composer) {
        if (raw) void AsyncStorage.removeItem(COMPOSER_DRAFT_STORE).catch(ignore);
        return;
      }
      restoreKeptDraft(s, draft);
    })();
  }, [ready]);
}
