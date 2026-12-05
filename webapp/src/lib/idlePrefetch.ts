const INTENT_EVENTS = ["pointerdown", "keydown"] as const;
const IDLE_TIMEOUT_MS = 4000;

// Runs `task` once: when the browser is next idle, or at the first tap or
// key press, whichever comes first, so a screen's file is usually in before
// the person asks for it. Returns a cancel function.
export function prefetchWhenIdle(task: () => void): () => void {
  let done = false;
  const idle = typeof window.requestIdleCallback === "function";
  const handle = idle
    ? window.requestIdleCallback(() => run(), { timeout: IDLE_TIMEOUT_MS })
    : window.setTimeout(() => run(), IDLE_TIMEOUT_MS / 2);
  const cancel = () => {
    if (idle) window.cancelIdleCallback(handle);
    else window.clearTimeout(handle);
    INTENT_EVENTS.forEach((name) => window.removeEventListener(name, run, true));
  };
  function run() {
    if (done) return;
    done = true;
    cancel();
    task();
  }
  INTENT_EVENTS.forEach((name) => window.addEventListener(name, run, { capture: true, passive: true }));
  return () => {
    done = true;
    cancel();
  };
}
