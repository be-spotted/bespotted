// Bespotted service worker: shows push notifications and opens the spot or operator inbox on click,
// and serves the app shell from the cache in sw-shell.js (only this origin's app files).
try {
  importScripts("/sw-shell.js");
} catch (e) {
  // Without the shell cache the app loads from the network and push still works.
}
const SPOT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const OPERATOR_PATHS = ["/admin/reports", "/admin/feedback", "/admin/automated"];
const NOTIFICATIONS_PATH = "/notifications";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  const shell = self.bespottedShell;
  // A first visit gets its shell stored now, so the next one starts from disk.
  if (shell) event.waitUntil(fetch("/", { cache: "no-cache" }).then((response) => shell.storeShell(response, Date.now())).catch(() => {}));
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("message", (event) => {
  const shell = self.bespottedShell;
  const data = event.data || {};
  if (!shell || data.type !== "bespotted:shell-running" || typeof data.entry !== "string") return;
  if (!/^\/assets\/index-[\w-]+\.js$/.test(data.entry)) return;
  event.waitUntil(shell.noteRunning(data.entry, Date.now()).catch(() => {}));
});

self.addEventListener("fetch", (event) => {
  const shell = self.bespottedShell;
  if (!shell) return;
  const origin = self.location.origin;
  if (shell.isShellNavigation(event.request, origin)) {
    event.respondWith(shell.serveNavigation(event.request, Date.now(), (work) => event.waitUntil(work)));
  } else if (shell.isAppFile(event.request, origin)) {
    event.respondWith(shell.serveAppFile(event.request));
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 80) : "Bespotted";
  const body = typeof data.body === "string" ? data.body.slice(0, 120) : "";
  const spotId = typeof data.spotId === "string" && SPOT_ID.test(data.spotId) ? data.spotId : null;
  const operatorPath = typeof data.path === "string" && OPERATOR_PATHS.includes(data.path) ? data.path : null;
  const inboxPath = data.path === NOTIFICATIONS_PATH ? NOTIFICATIONS_PATH : null;
  const path = spotId ? `/spots/${spotId}` : operatorPath || inboxPath || "/";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon-192.png",
      renotify: Boolean(operatorPath),
      tag: spotId ? `spot-${spotId}` : operatorPath ? `operator-${operatorPath.slice(7)}` : undefined,
      data: { path },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data && event.notification.data.path ? event.notification.data.path : "/";
  event.waitUntil(
    (async () => {
      const windows = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))
        .filter((client) => new URL(client.url).origin === self.location.origin);
      const client = windows.find((candidate) => candidate.focused) || windows[0];
      if (client) {
        const focused = await client.focus().catch(() => null);
        if (focused) {
          focused.postMessage({ type: "bespotted:open-path", path });
          return;
        }
      }
      await self.clients.openWindow(path);
    })(),
  );
});
