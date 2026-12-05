let registration: Promise<ServiceWorkerRegistration> | null = null;

// One registration for push and the app-shell cache. "none" makes the
// browser check sw.js and sw-shell.js against the server on every visit
// instead of trusting a cached copy, so a new release's worker takes over.
export function appWorkerRegistration() {
  registration ??= navigator.serviceWorker
    .register("/sw.js", { scope: "/", updateViaCache: "none" })
    .then(() => navigator.serviceWorker.ready)
    .catch((error: unknown) => {
      registration = null;
      throw error;
    });
  return registration;
}

// After the page has loaded and the browser is idle, so the worker never
// competes with the first paint or the feed.
// Tells the worker which release this page runs, so a page that came from
// the network (a first visit, a hard reload) moves the stored release forward.
function reportRunningRelease(registration: ServiceWorkerRegistration) {
  const entry = document.querySelector('script[type="module"][src^="/assets/index-"]')?.getAttribute("src");
  if (entry) registration.active?.postMessage({ type: "bespotted:shell-running", entry });
}

export function registerAppWorkerLater() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const register = () => {
    const start = () => void appWorkerRegistration().then(reportRunningRelease, () => undefined);
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(start, { timeout: 5000 });
    else window.setTimeout(start, 2000);
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
