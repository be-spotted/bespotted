// App-shell cache for the Bespotted web app, loaded by sw.js.
//
// A release's shell set is index.html plus every file it names. It is kept
// only when all of them downloaded, so a cached shell can always start, even
// after the server dropped that release's files. A visit is served from the
// set at once while the document is checked in the background; a new release
// is fetched then and runs on the next load. Only this origin's app files are
// stored: never API answers, photos or anything personal.
(function (scope) {
  var PREFIX = "bespotted-release-";
  var META_CACHE = "bespotted-shell-meta";
  var POINTER = "/__bespotted-shell-pointer";
  var SHELL = "/__bespotted-shell";
  // An older shell is not trusted: the visit goes to the network instead.
  var MAX_AGE_MS = 12 * 60 * 60 * 1000;
  var ENTRY = /<script type="module"[^>]*src="(\/assets\/[^"]+\.js)"/;
  var LINKED = /(?:src|href)="(\/[\w./-]+\.(?:js|mjs|css|png|svg|webmanifest))"/g;
  var CSS_URL = /url\((\/[\w./-]+\.(?:png|svg))\)/g;
  var LISTED = /<meta name="bespotted-(?:map-preload|shell-assets)" content="([^"]*)"/g;
  var KILL = /<meta name="bespotted-shell-cache" content="off"/;
  // The stored body is decoded text, so headers about the wire form go.
  var WIRE_HEADERS = ["content-encoding", "content-length", "transfer-encoding"];

  function filesOf(html) {
    var files = new Set();
    var match;
    LINKED.lastIndex = 0;
    while ((match = LINKED.exec(html))) files.add(match[1]);
    CSS_URL.lastIndex = 0;
    while ((match = CSS_URL.exec(html))) files.add(match[1]);
    LISTED.lastIndex = 0;
    while ((match = LISTED.exec(html))) {
      match[1].split(" ").forEach(function (file) {
        if (/^\/assets\/[\w.-]+$/.test(file)) files.add(file);
      });
    }
    return Array.from(files);
  }

  function entryOf(html) {
    var match = ENTRY.exec(html);
    return match ? match[1] : null;
  }

  async function readPointer() {
    var meta = await caches.open(META_CACHE);
    var stored = await meta.match(POINTER);
    return stored ? stored.json() : null;
  }

  async function writePointer(pointer) {
    var meta = await caches.open(META_CACHE);
    await meta.put(POINTER, new Response(JSON.stringify(pointer), { headers: { "Content-Type": "application/json" } }));
  }

  async function dropAll() {
    var names = await caches.keys();
    await Promise.all(
      names
        .filter(function (name) { return name === META_CACHE || name.indexOf(PREFIX) === 0; })
        .map(function (name) { return caches.delete(name); }),
    );
  }

  async function shellCaches() {
    var pointer = await readPointer();
    if (!pointer) return [];
    var names = [pointer.entry, pointer.previous].filter(Boolean).map(function (entry) { return PREFIX + entry; });
    var existing = await caches.keys();
    return Promise.all(
      names.filter(function (name) { return existing.indexOf(name) >= 0; }).map(function (name) { return caches.open(name); }),
    );
  }

  // A document gets the headers of the response it came in, so the stored
  // shell keeps the server's security headers (CSP, frame and referrer rules).
  function shellResponse(html, headers) {
    var kept = new Headers();
    headers.forEach(function (value, name) {
      if (WIRE_HEADERS.indexOf(name.toLowerCase()) < 0) kept.append(name, value);
    });
    kept.set("Content-Type", "text/html; charset=utf-8");
    return new Response(html, { headers: kept });
  }

  // The current shell, when it is complete and was confirmed recently, or of
  // any age when the network is not there.
  async function cachedShell(now, anyAge) {
    var pointer = await readPointer();
    if (!pointer || (!anyAge && now - pointer.checkedAt > MAX_AGE_MS)) return null;
    if ((await caches.keys()).indexOf(PREFIX + pointer.entry) < 0) return null;
    var cache = await caches.open(PREFIX + pointer.entry);
    var shell = await cache.match(SHELL);
    var entry = shell && (await cache.match(pointer.entry));
    return shell && entry ? shell : null;
  }

  // Stores the release a fresh document belongs to. Keeps the release before
  // it for pages still open on it, and drops older ones.
  async function storeShell(response, now) {
    if (!response || !response.ok || !/text\/html/.test(response.headers.get("content-type") || "")) return "skipped";
    var html = await response.text();
    if (KILL.test(html)) {
      await dropAll();
      return "dropped";
    }
    var entry = entryOf(html);
    if (!entry) return "skipped";
    var pointer = await readPointer();
    var name = PREFIX + entry;
    if (pointer && pointer.entry === entry && (await caches.keys()).indexOf(name) >= 0) {
      var current = await caches.open(name);
      if (await current.match(SHELL)) {
        await current.put(SHELL, shellResponse(html, response.headers));
        await writePointer({ entry: entry, previous: pointer.previous, checkedAt: now });
        return "confirmed";
      }
    }
    var files = filesOf(html);
    var answers = await Promise.all(
      files.map(function (file) {
        return fetch(file, { credentials: "same-origin" }).catch(function () { return null; });
      }),
    );
    if (answers.some(function (answer) { return !answer || !answer.ok; })) return "incomplete";
    var cache = await caches.open(name);
    await Promise.all(answers.map(function (answer, index) { return cache.put(files[index], answer); }));
    await cache.put(SHELL, shellResponse(html, response.headers));
    var previous = pointer && pointer.entry !== entry ? pointer.entry : pointer && pointer.previous;
    await writePointer({ entry: entry, previous: previous || null, checkedAt: now });
    var keep = [name, previous ? PREFIX + previous : null];
    var names = await caches.keys();
    await Promise.all(
      names
        .filter(function (other) { return other.indexOf(PREFIX) === 0 && keep.indexOf(other) < 0; })
        .map(function (other) { return caches.delete(other); }),
    );
    return "stored";
  }

  // A page tells which release it runs. One that came from the network
  // without the worker (its first load, a hard reload) may be newer than the
  // stored set; then the current release is stored, so no later visit goes
  // back to an older one.
  async function noteRunning(entry, now) {
    var pointer = await readPointer();
    if (pointer && pointer.entry === entry) return "same";
    var response = await fetch("/", { cache: "no-cache", credentials: "same-origin" });
    return storeShell(response, now);
  }

  function isShellNavigation(request, origin) {
    if (request.method !== "GET" || request.mode !== "navigate") return false;
    var url = new URL(request.url);
    return url.origin === origin && url.pathname.indexOf("/assets/") !== 0 && !/\.[a-z0-9]+$/i.test(url.pathname);
  }

  function isAppFile(request, origin) {
    if (request.method !== "GET" || request.mode === "navigate") return false;
    var url = new URL(request.url);
    return url.origin === origin && !url.search && /\.[a-z0-9]+$/i.test(url.pathname);
  }

  async function serveNavigation(request, now, waitUntil) {
    var network = fetch(request);
    var cached = await cachedShell(now).catch(function () { return null; });
    if (cached) {
      waitUntil(network.then(function (fresh) { return storeShell(fresh, now); }).catch(function () {}));
      return cached;
    }
    var response;
    try {
      response = await network;
    } catch (error) {
      var stale = await cachedShell(now, true).catch(function () { return null; });
      if (stale) return stale;
      throw error;
    }
    waitUntil(storeShell(response.clone(), now).catch(function () {}));
    return response;
  }

  async function serveAppFile(request) {
    var url = new URL(request.url).pathname;
    var stores = await shellCaches().catch(function () { return []; });
    for (var i = 0; i < stores.length; i += 1) {
      var hit = await stores[i].match(url);
      if (hit) return hit;
    }
    return fetch(request);
  }

  scope.bespottedShell = {
    MAX_AGE_MS: MAX_AGE_MS,
    filesOf: filesOf,
    entryOf: entryOf,
    cachedShell: cachedShell,
    storeShell: storeShell,
    noteRunning: noteRunning,
    dropAll: dropAll,
    isShellNavigation: isShellNavigation,
    isAppFile: isAppFile,
    serveNavigation: serveNavigation,
    serveAppFile: serveAppFile,
  };
})(self);
