# be-spotted web app

The web app at `https://app.be-spotted.org` (React, Vite). It is the main way
into Bespotted; the phone app (`../src`) is a 1:1 port of its phone view and
shares most logic with it. Moderation lives in the operator panel (`../admin`).

Look and behaviour: `docs/UI_GUIDELINES.md`. Speed budgets and measurement
scripts: `docs/PERFORMANCE.md`.

## Run

```sh
npm ci            # in the repo root: shared files type-check against its types
cd webapp
npm ci
npm run dev       # http://localhost:5173
```

Checks: `npm run typecheck` here, and `npm run test:mobile` in the repo root
(the `tests/web-*.test.mjs` files cover this app). `npm run test:e2e` walks a
new person's entry path in a real Chromium (CI runs it), see `docs/DEVELOPMENT.md`.

## Environment

Copy `.env.example` to `.env.local` and fill values in.

- `VITE_CLERK_PUBLISHABLE_KEY`: the public Clerk key. Without it the app boots
  in demo mode with local data. A live key only works on `be-spotted.org` and
  its subdomains, so local runs use demo mode or a development key.
- `VITE_API_URL`: backend base URL (default `http://127.0.0.1:8787`).
- `VITE_POSTHOG_API_KEY`: the public PostHog project key (`phc_`). Without it
  the app sends no analytics and never asks for consent.
  `VITE_POSTHOG_HOST` defaults to `https://eu.i.posthog.com`.
- `VITE_PLACE_SEARCH_URL`: place search (default `https://photon.komoot.io/api`).
- `VITE_TILE_BASE_URL`: the map style and tile fallback (default
  `<VITE_API_URL>/tiles`).

Outside production the backend allows any origin when `CORS_ALLOWED_ORIGINS`
is empty (`backend/src/cors.rs`), so local runs need no backend change.

## Production build

`npm run build:production` stops unless the Clerk key is `pk_live_`, the
PostHog key is `phc_` and every URL is public HTTPS (`scripts/releaseEnv.ts`).
Vite also reads `.env.local`, so pass every value explicitly. The exact
command, the release steps on the server, rollback and what the backend needs
for the web origin are in `docs/BETA_RUNBOOK.md`.

What the static server must do:

- Fall back to `index.html` for unknown paths (`/sso-callback`, `/spots/<id>`),
  with long cache headers for `dist/assets/` and `no-cache` for `index.html`.
- Serve `.well-known/assetlinks.json` as a real file with
  `Content-Type: application/json`, status 200 and no redirect, or Android App
  Links stay unverified.
- Serve the `.br` and `.gz` files the build writes next to every text file
  over 1 kB (`brotli_static`, `gzip_static`).

`public/sw.js` serves the app shell from the browser's cache
(`public/sw-shell.js`). `BESPOTTED_SHELL_CACHE=off` at build time is the kill
switch; `node scripts/shellUpdateCheck.mjs` checks the release path in a
browser.

## Architecture

- `src/features/map/MapScreen.tsx` is the one screen: a state hub
  (`controller/useMapState.ts`) plus one controller hook per area in
  `controller/` (feed, search, composer, profile, messages, notifications,
  Back). Sections read the state through a tracking proxy (`trackedCtx.ts`),
  so a tap renders only what changed.
- Logic shared with the phone app is imported with the `@shared/*` alias
  (`../src`), never copied: copy and types, API client, feed and map hooks,
  storage and pagination helpers, map theme and style tuning.
- `vite.config.ts` swaps three shared files that need Expo at runtime for web
  versions with the same exports: `lib/config`, `lib/media` and
  `i18n/defaultAppLanguage`. Shims in `shims/` cover `react-native`,
  `expo-constants`, `async-storage` (localStorage) and `expo-image-picker`
  (types only).
- `index.html` starts clerk-js before the bundle runs (`scripts/clerkBoot.ts`):
  the exact version and the headless build in `src/lib/clerkJs.ts`, which
  `ClerkProvider` asks for too. Bump that version with `@clerk/clerk-react`.
- MapLibre and the map layer are a separate chunk (`features/map/mapChunk.ts`)
  fetched at low priority. `MapLayerSlot` holds the map's place and keeps
  camera requests until it is in; then `mapBoot.ts` creates the map and
  `MapLayerSection` adopts it. Without WebGL2 the map shows a notice and the
  feed and sheets keep working.
- `mapHandle.ts` owns the style (stored copy first, then the hosted one, then
  the API proxy), `tileRetry.ts` asks again for tiles that failed, and
  `tilePrefetch.ts` loads tiles ahead (off with Save-Data and on 2G): the end
  of a camera flight and the posts next to the card in view go into the map's
  memory through `tileMemory.ts`, which reaches into maplibre's own parts and
  has to be checked on a maplibre upgrade (`perf/cardLanding.mjs`); a ring
  around the resting view goes into the HTTP cache.
- Sheets nobody sees on the first frame load from their own files
  (`features/map/lazySheets.tsx`) once the feed is in.
- Browser history is a stack of layers (`src/lib/historyStack.ts`,
  `backHistory.ts`): Back closes one layer at a time, and Escape walks the
  same chain (`controller/useEscapeChain.ts`).
- `ui/AlertHost.tsx` gives shared code the `Alert.alert(title, body, buttons)`
  call shape.
- Phone layout below 900 px, wide layout from 900 px (`ui/useIsWide.ts`).
