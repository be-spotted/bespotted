const RELOAD_KEY = "bespotted.chunk-reload-at";
const RELOAD_GUARD_MS = 5 * 60 * 1000;
const ENTRY = /<script type="module"[^>]*src="(\/assets\/[^"]+\.js)"/;

// Reloads the page unless this tab already did so in the last few minutes,
// so a file that keeps failing cannot start a reload loop.
export function reloadOnce(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY));
    if (last && Date.now() - last < RELOAD_GUARD_MS) return false;
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

function runningEntry() {
  return document.querySelector('script[type="module"][src^="/assets/"]')?.getAttribute("src") ?? null;
}

async function releaseChanged() {
  const running = runningEntry();
  if (!running) return false;
  try {
    const response = await fetch("/", { cache: "no-store", credentials: "same-origin" });
    if (!response.ok) return false;
    const deployed = ENTRY.exec(await response.text())?.[1];
    return Boolean(deployed && deployed !== running);
  } catch {
    return false;
  }
}

// A file of this release that will not load may be gone after a deploy. Only
// then is the page reloaded into the new release; on a bad network the
// screens retry on their own.
export function installChunkRecovery() {
  let checking = false;
  window.addEventListener("vite:preloadError", () => {
    if (checking || !navigator.onLine) return;
    checking = true;
    void releaseChanged().then((changed) => {
      checking = false;
      if (changed) reloadOnce();
    });
  });
}
