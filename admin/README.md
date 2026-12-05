# Bespotted operator panel

A small React + Vite app for the operator only, at
`https://admin.be-spotted.org`. It is the tool of record for moderation
(`docs/MODERATION_RUNBOOK.md`) and for place edits. The web app and the phone
app have no operator tools; their operator alerts link here.

## Pages

Clerk sign-in with Google, then `GET /api/admin/status`. A signed-in account
that is not in `ADMIN_USER_IDS` sees "Brak dostępu" and nothing else. The open
page's first reads go out next to that check; the server refuses them (403)
and the panel drops whatever came back.

The page lives in the URL hash, so a reload or an alert link lands on the same
page: none for the inbox, `#inbox/<queue>` (`reports`, `automated`, `hidden`,
`restricted`, `feedback`), `#stats`, `#actions`, `#places`, `#lab`, `#hub`.

- **Inbox**: the queues reported, automatic, hidden, banned (solo operator
  mode only) and feedback, with counts per tab. Reports page with "Wczytaj
  więcej"; the other queues show their first 100 rows, as the API returns
  them. Per item: content, media, the reporter's reason, ids, a link to the
  post, the one-click OK / Nie OK and the full decision form (claim, dismiss,
  hide with a rule and a legal basis, notify the author or not, approve or
  confirm a block, restore, resolve, ban, shadowban for spam, unban). Hide,
  restore, ban and unban ask for confirmation first. An open opinion has a
  one-click OK that closes it as done.
- **Statystyki** (`#stats`): tiles and daily charts over `GET /api/admin/stats`
  for 7, 14, 30 or 60 days, each compared with the previous period. The panel
  asks for twice the range to get that period from one request; 60 days has no
  comparison, because the API stops at 60. Team accounts (`ADMIN_USER_IDS` and
  `OFFICIAL_PUBLISHER_USER_IDS`) are left out by the API. The "Odbiorcy"
  section reads `GET /api/admin/analytics/audience` and
  `GET /api/admin/analytics/content`. Analytics numbers cover only people who
  agreed to analytics. Without the server's read key
  (`docs/POSTHOG_HANDOFF.md`) the analytics part says it is not connected; the
  content part works without it. The browser never calls the analytics
  service and holds no key for it.
- **Akcje na treści** (`#actions`): a list of posts from
  `GET /api/admin/spots` (`sort=recent|active`, `state=all|visible|hidden`, an
  opaque `cursor`, `limit` up to 50) with hide, restore and ban author on each
  card. The API has no text search, so the search box filters only the posts
  already loaded. A post link or a bare id opens that one target through
  `GET /api/admin/spots/{id}` or `GET /api/admin/replies/{id}`, whatever its
  visibility, hide or author ban. Actions go through
  `/api/admin/moderation/actions/{hide,restore,ban-author}`, each with a
  confirmation step. Reads are not logged anywhere (there is no read audit
  table).
- **Miejsca** (`#places`): a map and a list of every place hub override
  (`GET /api/place-hubs`). Custom circles can be added, moved, sized, renamed
  and deleted; a map hub (a meeting place from the map tiles, the same `poi`
  filter the apps use) can be renamed or hidden by clicking its dot. Writes go
  through `/api/admin/place-hubs`; the form checks the backend limits first.
  When the map style or its tiles do not load, the list and the form keep
  working.
- **Laboratorium** (`#lab`): the moderation lab (routes
  `/api/admin/moderation/lab/*`): a tester that dry-runs a text through the
  publish path, the eval set run on the server with history and a diff, judge
  notes, watch cases, and an image tester (`POST .../image-check`) that sends
  one picture through a real upload's path. Tester texts and pictures stay in
  the tab. Use: `docs/MODERATION_RUNBOOK.md`, "Moderation lab".

- **Centrum** (`#hub`): the owner's Bespotted calendar from Nextcloud, read
  only: a month grid (Warsaw time, Monday first) with the day's events in
  each cell, the next events or a picked day under it, and a to-do list of
  open tasks by due date with the done ones folded under it. `GET /api/admin/calendar` hands on the
  calendar's iCalendar text and the panel reads it (`src/hub/ics.ts`). The
  browser never sees the calendar's address. Repeats: daily, weekly (with
  weekdays), monthly and yearly, with an interval, an end date, a count,
  skipped and moved dates. An event with any other rule shows its first date
  only and the page names it. Everyone with panel access sees every entry of
  that calendar. Setup: publish the calendar in Nextcloud (share link), put
  the link with `?export` at the end into a secret file and point
  `OPERATOR_CALENDAR_ICS_URL_FILE_HOST` at it
  (`deploy/production.env.template`). In production the address is the
  `http://` one on the same host, because the backend container cannot reach
  the tailnet HTTPS address. Without the file the page says the calendar is
  not connected.

The panel still works against an older backend that lacks the admin reads
(`/api/admin/spots*`, `/api/admin/replies/{id}`): it falls back to the normal
signed-in reads and says so on the page. Then hidden and expired posts are
missing from the list and the state filter is off. A backend without the lab
answers `404` and the lab page says so.

What the stats API lacks for a better dashboard: a history of total and
weekly active accounts (only "now" exists, so those two tiles have no
comparison), more than 60 days, and a reply-time distribution (only "within
24 h" exists).

## Code

- Decision logic is shared with the apps through `@shared` (`../src`):
  `lib/api/adminApi.ts` and `features/moderation/`.
  `scripts/check-admin-isolation.mjs` (run in CI) fails when anything under
  `src/` or `webapp/src/` imports from `admin/`, so the panel never reaches a
  user bundle.
- Look: the panel imports the web app's token stylesheet
  (`webapp/src/styles/tokens.css`), so colors, type, radii and spacing are the
  app's and never copied. Default theme `oled`, `light` when the system asks
  for it. Rules: "Operator panel" in `docs/UI_GUIDELINES.md`.
- `src/ui/`: the panel's own primitives (`Button`, `Badge`, `Card`, `Dialog`,
  `Tabs`, `Table`, `StatTile`, states). A page uses these instead of styling
  its own controls. `src/copy.ts` holds the panel's strings (Polish).
- `src/auth/` Clerk session, the status check and the API client;
  `src/inbox/` queues and items; `src/decision/` the decision and ban forms;
  `src/stats/` tiles, charts and `audience/`; `src/direct/` one target and
  `browse/` (the post list); `src/places/` validation, the list, the form and
  `map/`; `src/moderationLab/` the lab; `src/hub/` the calendar page; `src/shell/` the top bar, the hash
  routing (`pages.ts`) and page loading.
- Loading: `index.html` holds a static copy of the top bar and a page
  skeleton, and starts clerk-js at the exact version in `src/clerkJs.ts`
  (`scripts/clerkBoot.ts`). Each page is its own chunk (`pageModules.tsx`);
  only the places page carries MapLibre. Data stays fresh in memory for a
  minute. The build writes `.gz` and `.br` copies next to every text asset.
- Operator data stays in the in-memory query cache and is cleared on sign out.
  Nothing is written to `localStorage`, `sessionStorage` or IndexedDB (Clerk
  keeps only its own session). No analytics, and `noindex`.

## Run locally

Needs a backend on your machine (see `docs/DEVELOPMENT.md`) with your Clerk
account id in `ADMIN_USER_IDS`, and for bans
`ACCOUNT_RESTRICTIONS_ENABLED=true` plus `ACCOUNT_RESTRICTIONS_SOLO_OPERATOR=true`.

```sh
npm ci            # in the repo root: shared files type-check against its types
cd admin
npm ci
cp .env.example .env.local   # then set VITE_CLERK_PUBLISHABLE_KEY
npm run dev                  # http://localhost:5180
npm test
```

The dev server proxies `/api/` and `/uploads/` to `ADMIN_DEV_API_TARGET`
(default `http://127.0.0.1:8787`), like production does on its own origin, so
the backend needs no CORS change. Use the Clerk instance the backend's
`CLERK_ISSUER` trusts.

## Environment

- `VITE_CLERK_PUBLISHABLE_KEY`: the public Clerk key. Never a secret key.
- `VITE_API_URL`: empty for the same origin (default). Set it only to call an
  API on another origin; that origin then needs CORS for the panel.
- `ADMIN_BASE_PATH`: the path the panel is served under (default `/`).
- `VITE_TILE_BASE_URL`: the API's tile gateway, used only when OpenFreeMap
  fails (default `https://api.be-spotted.org/tiles`). The gateway answers
  cross-origin requests only from `CORS_ALLOWED_ORIGINS`, so for the fallback
  to work there, add `https://admin.be-spotted.org` to it.
- `ADMIN_DEV_API_TARGET`, `ADMIN_DEV_PORT`: dev server only.

`npm run build:production` stops unless the Clerk key is `pk_live_`, the API
URL is empty or HTTPS, and the base path starts and ends with `/`.

## Deployment

The panel runs at `https://admin.be-spotted.org`, reachable only inside the
tailnet. nginx
serves `/var/lib/bespotted-admin/current`, a link to `releases/<sha>`, with a
fallback to `index.html` for `/sso-callback`, `no-cache` for `index.html`,
`X-Robots-Tag: noindex` and a 12 MB body limit for the lab's image tester.
`/api/` and `/uploads/` are proxied to the backend on the same origin, and
`https://admin.be-spotted.org` must be in the backend's
`CLERK_AUTHORIZED_PARTIES`. The release live now is named in
`docs/RELEASE_STATUS.md`.

A release is `npm run build:production` in `admin/` with the public Clerk key
(`pk_live_`) and an empty `VITE_API_URL`, copied to a new release directory,
then `current` is switched to it. The vhost sends no Content-Security-Policy;
if one is added, it must allow `tiles.openfreemap.org` and the tile gateway in
`connect-src` and `img-src` (the map worker loads from the panel's own origin).
