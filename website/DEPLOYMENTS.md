# Website deployments

Records of deploys of `be-spotted.org`, newest first. How to deploy:
[README.md](./README.md), "Deploy". The version live now is named only in
[docs/RELEASE_STATUS.md](../docs/RELEASE_STATUS.md).

Only the 5 newest records stay here. When you add one, delete the oldest:
`git log -- website/DEPLOYMENTS.md` keeps the rest.

## 2026-11-28 open hub pin without a double

- Deployed at: `2026-11-28` by the agent (fast iteration mode), from the PC
  with `npx wrangler@latest deploy` on an archive of the commit.
- Source commit: `9f40c45a` (#824): the open hub pin grows from the bottom of
  its square, so the poster's copy of the PWR hub no longer peeks out under it.
- `production` was fast-forwarded from `7a2bd0e` to `9f40c45`. Web app,
  backend and operator panel unchanged.
- Cloudflare Worker version: `55378f8e-0428-4da8-a933-2a86d49a7e4f`.
- Rollback Worker version: `d29aeef3-1a70-4613-b422-5b9fbeeaf0dd`.
- Verified live: `/` returns `200`, served `home.css` and `night-map-pin.js`
  have the change, a headless Chromium screenshot at 1920x1100 shows one pin.
- Not verified: phone layout, the live film after the poster (needs WebGL).

## 2026-11-28 privacy facts match the code

- Deployed at: `2026-11-28T14:57+01:00` by the agent (fast iteration mode), from
  the PC with `npx wrangler@4 deploy` on an archive of the commit.
- Source commit: `7a2bd0ec` (#821): the privacy page (PL and EN, same version
  `2026-11-06-beta.5`, "uzupełniona 2026-11-28") says sign-in is Clerk and
  Google only, the encrypted off-site copy in R2 EU runs, a post lives 1 hour
  to 31 days, and guests see profiles and people search.
- `production` was fast-forwarded from `11a3269` to `7a2bd0e`. Web app
  released too (`sw.js`), see `docs/RELEASE_RECORDS.md`. Backend unchanged.
- Cloudflare Worker version: `d29aeef3-1a70-4613-b422-5b9fbeeaf0dd`.
- Rollback Worker version: `b9a414a0-b273-425f-bd4d-e79cb8d898f0` (only loses
  this change).
- Verified live: `/`, `/en/`, `/privacy/`, `/support/` return `200`, an unknown
  route returns `404`, CSP header still sent, the four corrected sentences and
  the new date are served. `check-legal-pages` passed before the deploy, 1
  changed asset uploaded.
- Not verified: mobile layout (text-only change).

## 2026-11-27 crawlers keep the Polish homepage

- Deployed at: `2026-11-27` by the agent (fast iteration mode), from the PC with
  `npx wrangler@4 deploy` on an archive of the commit.
- Source commit: `b47941a8` (#806): `theme.js` no longer sends crawlers from `/`
  to `/en/`, so Google stops reading `/en/` as the canonical of `/` and dropping
  `/en/` as a duplicate. `sitemap.xml` lists the pl/en alternates.
- `production` was fast-forwarded from `4147d245` to `b47941a8`. Backend and web
  app unchanged: the range only touches `website/`, `tests/` and `docs/`.
- Cloudflare Worker version: `b9a414a0-b273-425f-bd4d-e79cb8d898f0`.
- Rollback Worker version: `8deae411-61b7-418a-a45f-4ae727d22ad2` (only loses
  this change).
- Verified live: `/`, `/en/`, `/support/` return `200`, an unknown route returns
  `404`, CSP header still sent, the new `theme.js` and sitemap are served.
  Headless Chromium with an English language: a Googlebot user agent stays on
  `/` with canonical `/`, a normal browser still moves to `/en/`.
  `check-legal-pages` passed before the deploy, 2 changed assets uploaded.
- Not verified: how Google re-indexes the pages; that takes days in Search
  Console.

## 2026-11-22 simpler homepage hero

- Deployed at: `2026-11-22T14:12+01:00` by the agent (fast iteration mode), from
  the PC with `npx wrangler@4 deploy` on an archive of the commit.
- Source commit: `5b10f1e3` (#740): the headline is "Zobacz, co się dzieje na
  PWR.", the paragraph under it is gone, the button says "Otwórz mapę" with
  "Bez konta, za darmo." next to it, "spotkania" became "wydarzenia", and the
  footer sits below the first screen. The map credit shows on load and folds
  into an "i" button after five seconds. Same in English.
- `production` was fast-forwarded from `30e68bc9` to `5b10f1e3`. Backend and web
  app unchanged: the range only touches `website/` and `docs/`.
- Cloudflare Worker version: `7a4f941e-a2b9-41ab-a5dd-a66ad9586e72`.
- Rollback Worker version: `8a4585dc-791c-4f9b-903a-18ec36141232` (only loses
  this change).
- Verified live: `/`, `/en/` and `/support/` return `200`, an unknown route
  returns `404`, CSP header still sent, the new title, headline and button are
  in the HTML. Headless Chromium at 390 and 1440 px: no horizontal scroll, the
  footer starts at the fold, the credit is open on load, hidden after five
  seconds and opens again on click. `check-legal-pages` passed before the
  deploy, 5 changed assets uploaded.
- Not verified: a real phone, and the live map film (headless Chromium has no
  hardware WebGL, so it showed the poster). The poster still has English notes.

## 2026-11-22 site JSON-LD

- Deployed at: `2026-11-22T14:06+01:00` by the agent (fast iteration mode), from
  the PC with `npx wrangler@4 deploy` on an archive of the commit.
- Source commit: `30e68bc9` (#738): `WebSite` and `Organization` JSON-LD on
  `/`, new `lastmod` for `/` in `sitemap.xml`.
- Cloudflare Worker version: `8a4585dc-791c-4f9b-903a-18ec36141232`.
- Rollback Worker version: `5be24fd6-6e32-421e-b916-eadd9c1fb932`. That version
  was live before this deploy and has no record here; its `/`, `/en/`,
  `home.css` and `night-map.js` matched `main` at `a7cbe5c` byte for byte.
- Verified live: the JSON-LD on `/` parses and holds both types, `/`, `/en/`,
  `/support/`, `/privacy/` return `200`, an unknown route returns `404`, CSP
  header still sent, the sitemap has the new date. `check-legal-pages` passed
  before the deploy, 2 changed assets uploaded.
- Not verified: Google's Rich Results Test, how the result looks in search.
