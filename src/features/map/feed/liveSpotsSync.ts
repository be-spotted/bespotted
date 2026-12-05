import type { LiveStreamHandlers } from "./liveSpotStream";

// A burst of posts is one reload, spread over a moment so every open map does
// not ask at the same instant.
const SETTLE_MS = 1_200;
const JITTER_MS = 1_800;
const MIN_GAP_MS = 8_000;
// A dropped stream is opened again after a few seconds. A refused one (busy
// server, offline, a deploy) waits 30 to 90 s, and a reload after a gap waits
// up to 15 s, so open maps do not all come back at the same moment.
const REOPEN_MS = 2_000;
const REOPEN_JITTER_MS = 3_000;
const RETRY_MS = 60_000;
const RESYNC_JITTER_MS = 15_000;

type Timer = ReturnType<typeof setTimeout>;

export type LiveSpotsSyncInput = {
  openStream: (handlers: LiveStreamHandlers) => () => void;
  // A quiet load answers false when it gave way to a load the user started.
  reload: () => Promise<boolean | void>;
  matters: (places: [number, number][]) => boolean;
  // A reload brings back the first page only; past it the user keeps their list.
  paged: () => boolean;
  // The map is out of sight with the stream still open: a reload waits for resume().
  held?: () => boolean;
  now?: () => number;
  random?: () => number;
  setTimer?: (run: () => void, ms: number) => Timer;
  clearTimer?: (timer: Timer | undefined) => void;
};

// Keeps an open map in step with new, edited and removed posts. The stream only
// says that something changed near a place; the list is then reloaded through
// the normal route, which applies every visibility rule.
export type LiveSpotsSync = ReturnType<typeof createLiveSpotsSync>;

export function createLiveSpotsSync(input: LiveSpotsSyncInput) {
  const now = input.now ?? Date.now;
  const random = input.random ?? Math.random;
  const setTimer = input.setTimer ?? ((run: () => void, ms: number) => setTimeout(run, ms));
  const clearTimer = input.clearTimer ?? ((timer: Timer | undefined) => clearTimeout(timer));
  let active = false;
  let closeStream: (() => void) | null = null;
  let reloadTimer: Timer | undefined;
  let reopenTimer: Timer | undefined;
  let lastReload = 0;
  let interrupted = false;
  let missedWhileHeld = false;

  const reload = () => {
    reloadTimer = undefined;
    if (!active) return;
    if (input.held?.()) {
      missedWhileHeld = true;
      return;
    }
    if (input.paged()) return;
    lastReload = now();
    void input.reload().then((ran) => {
      // That load may have read the list before this change; try again shortly.
      if (ran === false) schedule();
    });
  };
  const schedule = (spread = JITTER_MS) => {
    if (!active || reloadTimer) return;
    const settle = SETTLE_MS + random() * spread;
    reloadTimer = setTimer(reload, Math.max(settle, lastReload + MIN_GAP_MS - now()));
  };
  const resync = () => schedule(RESYNC_JITTER_MS);

  const open = () => {
    reopenTimer = undefined;
    if (!active) return;
    closeStream = input.openStream({
      onOpen: () => {
        // Changes made while the stream was down were not heard.
        if (interrupted) resync();
        interrupted = false;
      },
      onInterrupt: () => {
        interrupted = true;
      },
      onEvent: ({ event, data }) => {
        if (!active) return;
        if (event === "resync") resync();
        if (event !== "spots") return;
        try {
          const { places } = JSON.parse(data) as { places: [number, number][] };
          if (input.matters(places)) schedule();
        } catch {
          resync();
        }
      },
      onEnd: (end) => {
        closeStream = null;
        if (!active) return;
        interrupted = true;
        const wait = end === "dropped"
          ? REOPEN_MS + random() * REOPEN_JITTER_MS
          : RETRY_MS * (0.5 + random());
        reopenTimer = setTimer(open, wait);
      },
    });
  };

  const stop = () => {
    active = false;
    clearTimer(reloadTimer);
    clearTimer(reopenTimer);
    reloadTimer = undefined;
    reopenTimer = undefined;
    closeStream?.();
    closeStream = null;
  };

  return {
    // Opens the stream. `missed`: the map was out of the stream for a while
    // (in the background), so reload once.
    start: (missed = false) => {
      if (active) return;
      active = true;
      interrupted = false;
      open();
      if (missed) schedule();
    },
    stop,
    // The map is back in sight: a reload held meanwhile runs now.
    resume: () => {
      if (!missedWhileHeld) return;
      missedWhileHeld = false;
      schedule();
    },
  };
}
