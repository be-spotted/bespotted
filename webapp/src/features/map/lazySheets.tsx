import { useEffect, useRef, type ComponentType } from "react";

import { MAP_COPY } from "@shared/features/map/mapCopy";

import { reloadOnce } from "../../lib/chunkRecovery";
import { prefetchWhenIdle } from "../../lib/idlePrefetch";
import { lazyComponent, useLazyComponent, type LazyComponent } from "../../lib/lazyComponent";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

type SheetProps = { ctx: MapCtx };
type LazySheet = {
  component: LazyComponent<SheetProps>;
  isOpen: (ctx: MapCtx) => boolean;
  close: (ctx: MapCtx) => void;
};

const sheet = (
  load: () => Promise<ComponentType<SheetProps>>,
  isOpen: (ctx: MapCtx) => boolean,
  close: (ctx: MapCtx) => void,
): LazySheet => ({ component: lazyComponent<SheetProps>(load), isOpen, close });

// Screens nobody sees on the first frame, in their own files. Each sheet
// returns nothing while closed, so before its file is in, nothing is missing.
export const LAZY_SHEETS = {
  composer: sheet(() => import("../spots/ComposerSheet").then((m) => m.ComposerSheet), (ctx) => ctx.composer, (ctx) => ctx.setComposer(false)),
  settings: sheet(() => import("../settings/SettingsSheet").then((m) => m.SettingsSheet), (ctx) => ctx.settingsOpen, (ctx) => ctx.setSettingsOpen(false)),
  profile: sheet(() => import("../profile/ProfileSheet").then((m) => m.ProfileSheet), (ctx) => ctx.profileOpen, (ctx) => ctx.setProfileOpen(false)),
  editProfile: sheet(() => import("../profile/EditProfileSheet").then((m) => m.EditProfileSheet), (ctx) => ctx.profileEditorOpen, (ctx) => ctx.closeProfileEditor()),
  notifications: sheet(() => import("../settings/NotificationsSheet").then((m) => m.NotificationsSheet), (ctx) => ctx.notificationsOpen, (ctx) => ctx.setNotificationsOpen(false)),
  messages: sheet(() => import("../messages/MessagesSheet").then((m) => m.MessagesSheet), (ctx) => ctx.messagesOpen, (ctx) => ctx.closeMessages()),
  savedSpots: sheet(() => import("../profile/SavedSpotsSheet").then((m) => m.SavedSpotsSheet), (ctx) => ctx.savedSpotsOpen, (ctx) => ctx.closeSavedSpots()),
  feedback: sheet(() => import("../moderation/FeedbackNote").then((m) => m.FeedbackNote), (ctx) => ctx.feedbackOpen, (ctx) => ctx.closeFeedback()),
  report: sheet(() => import("../moderation/ReportSheet").then((m) => m.ReportSheet), (ctx) => Boolean(ctx.reportDraft), (ctx) => ctx.closeReport()),
};

const preloadAll = () => {
  for (const { component } of Object.values(LAZY_SHEETS)) void component.preload().catch(() => undefined);
};

// Fetches every sheet once the first feed is in, when the browser is idle
// or at the first tap, so opening one later is instant. Back online, a sheet
// that failed to download is fetched again.
export function useSheetPrefetch(feedLoading: boolean) {
  useEffect(() => {
    if (feedLoading) return;
    const cancel = prefetchWhenIdle(preloadAll);
    window.addEventListener("online", preloadAll);
    return () => {
      cancel();
      window.removeEventListener("online", preloadAll);
    };
  }, [feedLoading]);
}

// A sheet whose file will not download closes again with a note, so the map
// is not left stepped aside for a screen that never comes. Browsers may keep
// a failed download for the life of the page, so a second failure while
// online reloads the page once.
export function LazySheetSlot({ entry, ctx }: { entry: LazySheet; ctx: MapCtx }) {
  const failures = useRef(0);
  const Sheet = useLazyComponent(entry.component, entry.isOpen(ctx), () => {
    failures.current += 1;
    if (failures.current > 1 && navigator.onLine && reloadOnce()) return;
    entry.close(ctx);
    ctx.setSnack(MAP_COPY[ctx.language].screenOpenFailed);
  });
  return Sheet ? <Sheet ctx={ctx} /> : null;
}
