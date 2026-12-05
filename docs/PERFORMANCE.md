# Web app performance

How fast the web app (https://app.be-spotted.org) starts and answers, the
budgets it is held to, how to measure it, and what still costs the most.
The numbers are lab measurements from 2026-11-15 and 2026-11-16. Phone app
speed is in [DEVELOPMENT.md](./DEVELOPMENT.md), "Bramka wydajności na telefonie".

## Budgets

Throttled mid-phone profile unless stated: 4x slower CPU and the DevTools
"Slow 4G" link (562.5 ms request latency, 1.44 Mbit/s down, 675 kbit/s up).

| What | Budget |
| --- | --- |
| Warm load: shell and last known content painted | under 500 ms |
| Warm load: usable, fresh feed in place | under 1.5 s |
| Cold load: first paint | under 1 s |
| Cold load: usable feed | under 2.5 s |
| Cold load: main thread blocked (long tasks over 50 ms, summed) | under 300 ms |
| First-load JavaScript for the first screen, compressed, without the map library | under 200 kB |
| Next paint after a tap, every listed interaction (a skeleton counts) | under 100 ms |
| Back | under 100 ms |
| Layout shift on load ("paint once") | 0 |

No interaction may wait for a network answer to show its first frame.

## How to measure

Scripts live in `webapp/scripts/perf/`. Run them from `webapp/`. They need
only Node and a Chromium binary
(`CHROMIUM=/nix/store/*-chromium-unwrapped-*/libexec/chromium/chromium`).
Production stays read-only: every API write and analytics call is refused in
the browser. None of them runs in CI.

- `node scripts/perf/boot.mjs --runs 3 --out <dir>` (`npm run perf:boot`)
  loads the app cold (empty cache and storage) and warm (second visit), at
  390x844 and 1440x900, throttled and not. It writes the request waterfall of
  every load as JSON and a median table (`summary.md`). Columns: `fcp` first
  paint, `splashGone` the boot splash hides (the shell is painted), `feedRow`
  the first post row or card is visible, `mapPin` the first map marker,
  `tbtToFeed` blocking time until the feed shows, `clerkJsStart` and
  `clerkClientEnd` when Clerk's script starts and its session answer ends,
  `firstApiStart` the first API call.
- `--web http://127.0.0.1:<port>` replaces the app's own files with a local
  build while the API and Clerk stay on production.
  `node scripts/perf/serveDist.mjs <dist> <port>` serves a build with the
  production cache headers and on-the-fly compression, so two builds compare
  under equal terms.
- The service worker only runs on the app's own origin. To measure it, serve
  the build over HTTPS (`SERVE_TLS_KEY`, `SERVE_TLS_CERT` with a throwaway
  certificate for `app.be-spotted.org`) and pass `--web https://127.0.0.1:<port>`:
  Chromium then maps the host to that server. `PERF_TLS_SPKI` must hold the
  certificate's key hash
  (`openssl x509 -in cert.pem -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64`):
  with a plain certificate error Chromium keeps nothing in its HTTP cache and
  every "warm" load is really cold.
- `node scripts/perf/compare.mjs --before <url> --after <url>`
  (`npm run perf:compare`) measures two local builds in alternating rounds and
  prints a before and after table. Use it for every change: the PC is shared
  with other sessions, and two sequential runs on a busy machine differed by
  more than the change itself.
- The service worker fetches for itself, past any request rewriting: on a
  stand that swaps a local build in by rewriting requests (`--web http://...`,
  the QA driver's `QA_WEB`), every load after the first is production. The
  scripts bypass the worker in that mode and for taps
  (`Network.setBypassServiceWorker`); a manual stand has to do the same, or
  serve the build on the stand-in host (`--web https://...`), where the
  worker only ever sees the local build.
- `--auth team` signs in as a real account through a one-time Clerk ticket
  (`PERF_CLERK_SECRET_FILE`, `PERF_USER_ID`) and revokes that session after.
- `node scripts/perf/interactions.mjs --auth guest,team`
  (`npm run perf:interactions`) taps through the common interactions with real
  input events. `next paint` is the Event Timing duration (what INP reports):
  tap to the next frame. `content` is tap to the frame where the answer shows.
  It lists the API reads each tap starts.
- `node scripts/perf/tapRenders.mjs --web https://127.0.0.1:<port>` taps
  through the map screen (hub, post from a card and from the list, Back, a
  card swipe, the list, the "Map" pill, a pin, the feed switch) and reports,
  per tap, the next paint, the time in event handlers, the time to the
  answer, and how many React commits and components ran. Components are
  counted through the DevTools hook React calls on every commit, also in a
  production build (`renderProbe.mjs`).
- `node scripts/perf/cardLanding.mjs --web <url> --throttle on` swipes the
  phone card row over posts it spreads about 4 km apart and prints, per swipe,
  how long the base map had a hole while it moved and after it landed.
  `--throttle cpu` keeps the network fast, so only the tile parse is left.
  The goal is 0 ms after landing when the person looked at a card for 1.5 s.
- `node scripts/perf/warmShift.mjs --web <url> --runs 3 --throttle on` prints
  the layout shift of warm phone loads at the campus view and at the country
  view, with the nodes that moved.
- `node scripts/perf/backPresses.mjs --web <url>` presses Back the way
  Chrome's button does, on the phone layout, and prints one line per scenario.
- `node scripts/perf/bundleReport.mjs` (`npm run perf:bundle`) builds the app
  and prints each chunk's brotli size and which source areas fill it.

What the scripts cannot show:

- The clock. A stored shell that was not confirmed for 12 hours is not used
  (`MAX_AGE_MS` in `webapp/public/sw-shell.js`), so a visit after a longer
  break waits for the document's round trip like a first warm visit did.
- A real phone, Safari and iOS. Headless Chromium draws WebGL in software, so
  map frame times are pessimistic; network and main-thread numbers are not
  affected.
- Exact values. Blocking time (`tbtToFeed`) moves by 2x between identical runs
  on the shared PC; treat it as a rough signal, and the timings as medians.

## How the app loads

The budgets are met by five things. Keep them when changing the boot path.

- `index.html` starts the exact clerk-js file (version and headless build in
  `webapp/src/lib/clerkJs.ts`) while the app bundle is still loading, and
  `ClerkProvider` adopts it. No redirect through the major-version URL and no
  Clerk UI chunks. The operator panel does the same (`admin/src/clerkJs.ts`).
- MapLibre, the map layer and the boot map are one chunk
  (`features/map/mapChunk.ts`), fetched at low priority once the stylesheet is
  in (`public/boot-preload.js`). The sheets nobody sees on the first frame load
  from their own files (`features/map/lazySheets.tsx`). The post sheet stays in
  the first bundle for shared links.
- A returning guest gets the shell without waiting for Clerk
  (`features/auth/authShape.ts`): only when every `__client_uat` marker is `0`
  and there is no `__session` cookie. No cookie, a member's cookie or anything
  unreadable keeps the splash until Clerk answers. A member never gets the
  guest shell or its cached feed.
- The service worker (`public/sw.js`, `public/sw-shell.js`) answers a visit
  from the stored release at once and checks the document in the background.
  A new release runs on the next load. The guest's last feed and topics
  (`guestHubsCache.ts`) paint at once. Kill switch and the update check:
  [BETA_RUNBOOK.md](./BETA_RUNBOOK.md).
- Sections of the map screen read its state through a tracking proxy
  (`features/map/trackedCtx.ts`, `trackedSection.tsx`): a section renders
  again only when a value it read changed. The feed stays mounted under a post
  or panel, so Back does not build the list again. A test fails the build if
  code compares the screen state of two renders.

The build writes `.br` and `.gz` next to every text file, and the web vhost in
the fleet config serves them (`brotli_static`, `gzip_static`).

How many web releases the server must keep: a page the service worker serves
takes every file of its release from the worker's cache (the current release
and the one before). A tab that did not come from the worker (a first visit, a
hard reload, a browser without service workers) loads its lazy chunks from the
server for as long as it stays open. Keep at least the current and the
previous release, and in practice every release deployed in the last 24 hours.

## Numbers

### Loads (2026-11-15, lab, throttled)

Local build with the service worker, on the HTTPS stand-in, `compare.mjs`,
medians in ms (3 rounds for guests, 2 signed in).

| Case | First paint | Shell | Feed usable | Map pin | Budget |
| --- | --- | --- | --- | --- | --- |
| Guest phone, warm | 316 | 377 | 927 | 3669 | met |
| Guest desktop, warm | 236 | 400 | 1284 | 3520 | met |
| Member phone, warm | 324 | 1485 | 2385 | 4406 | shell and feed fail |
| Guest phone, cold | 2076 | 4568 | 6022 | 7718 | fails |
| Guest desktop, cold | 1980 | 4794 | 6028 | 8094 | fails |
| Member phone, cold | 2552 | 4394 | 5794 | 7548 | fails |

Layout shift was 0. First-load JavaScript for the shell and the feed is
201 kB (brotli, app files only), so the 200 kB budget is met for the app's own
files; clerk-js adds about 70 kB from Clerk's host. The map chunk with
MapLibre and its worker is 373 kB at low priority, the sheets 31 kB on demand.

A newer production check on a faster link (2026-11-27, release `40750e2`,
390x844, 4x slower CPU, "Fast 4G", guest, median of 3): cold first post 1.5 s,
first pin 1.8 s; warm list answer 0.17 s. Source: the release record of that
day.

### Taps (2026-11-16, lab, throttled)

`tapRenders.mjs`, 3 runs, service worker bypassed, medians. Next paint in ms
(handlers in ms), then components rendered. Budget: 100 ms.

| Tap | Phone | Desktop |
| --- | --- | --- |
| Open post (card on a phone, list row on a desktop) | 288 (125), 221 | 288 (114), 361 |
| Back from post | 104 (12), 54 | 264 (23), 129 |
| Open post from the list | 240 (97), 237 | |
| Back from post (list) | 152 (74), 127 | |
| Open the list | 88 (2), 1796 | |
| Map pill | 64 (1), 466 | |
| Tap hub | 456 (138), 342 | 360 (95), 358 |
| Back from hub | 504 (112), 496 | 376 (155), 1780 |
| Tap pin | 152 (82), 218 | not reached |
| Back from pin | 96 (62), 54 | |
| Switch feed to events | 392 (65), 369 | 256 (144), 1823 |
| Switch feed back | 304 (106), 663 | 184 (54), 2678 |

These runs were on a PC at load 30 to 45, and headless Chromium draws the map
with software WebGL: after the handlers, most of what is left is style,
layout, paint and the map's redraw, which a real phone's GPU does far faster.
The 100 ms budget has to be checked on a real phone.

Not measured after the changes: search, settings, composer, notifications,
messages, save, follow, reply send and mark read.

### Real phone

Not measured since the changes above. The only run is from 2026-11-15, before
them (Xiaomi 2201116PG, Android 13, Chrome 157, guest, Wi-Fi on the server's
LAN): warm shell 992 ms, warm feed 1938 ms, taps 160 to 344 ms to the next
paint, the photo viewer 88 ms. The tab crashed twice in 25 minutes under
memory pressure; feed photos were full size then (sized copies exist now, see
[R2_MEDIA_STORAGE.md](./R2_MEDIA_STORAGE.md)).

### API (2026-11-15)

Guest reads at boot, measured from Poland through Cloudflare and the tunnel
(time to first byte on an open connection, compressed size). Cache values are
from the code.

| Endpoint | TTFB | Size | Cache |
| --- | --- | --- | --- |
| `/api/runtime-config` | 35 to 50 ms | 0.6 kB | `no-store` |
| `/api/push/config` | 30 to 60 ms | 0.6 kB | none |
| `/api/public/hubs?limit=14` | 30 to 60 ms | 0.6 kB | none |
| `/api/place-hubs` | 30 to 60 ms | 0.5 kB | 60 s |
| `/api/public/spots/points` | 45 to 70 ms | 3.2 kB | 10 s |
| `/api/public/spots?limit=80` | 40 to 60 ms | 19 kB (79 kB raw) | none |
| `/api/public/spots/<id>/replies` | 40 to 60 ms | 0.8 kB | none |
| `/api/public/users/<id>` | 40 to 70 ms | 0.4 kB | none |

The server is not the bottleneck: on Slow 4G each request costs the 562 ms
link latency, and order and count matter far more than server time.

## What still costs the most

| # | Cause | Cost | Fix |
| --- | --- | --- | --- |
| 1 | Cold loads: every request costs a round trip, and a first visit has no service worker | cold feed about 6 s on Slow 4G (budget 2.5 s) | open |
| 2 | Members wait for Clerk's round trip before their shell | member warm shell about 1.5 s (budget 500 ms) | open, by design today |
| 3 | Taps on a hub, Back from a hub and the feed switch | 300 to 500 ms to the next paint in the lab | open; check on a real phone first |
| 4 | A post's replies and a profile are fetched again on every open | one round trip per open | a short in-memory cache with prefetch on intent; the replies hook (shared with the app) must drop it on every reply write |
| 5 | Pin pictures are drawn with `getImageData` in `spotPinImages.ts` | about 490 ms of the throttled main thread on a warm load (2026-11-15) | a cache of drawn pins across loads, or drawing fewer at once |

API proposals, none urgent: `Server-Timing` on the read endpoints, `ETag` on
the public reads, and a short `public, max-age` on `/api/public/hubs` and
`/api/push/config`.
