# be-spotted.org

Static, tracker-free site deployed as Cloudflare Workers Static Assets
(`wrangler.jsonc`, Worker `be-spotted-waitlist`). It holds the homepage, whose
one button opens the web app (`https://app.be-spotted.org/?src=landing`), and
the support, report, legal, account-deletion and child-safety pages. The site
collects nothing: contact goes through mail links.

The landing page follows docs/UI_GUIDELINES.md: OLED by default with a light
variant, and the same `--bs-*` color roles as `webapp/src/styles/tokens.css`.
The browser stores only the selected theme and explicit language choice in
localStorage. Neither value is sent to the Worker or used for tracking.

The Polish homepage lives at `/` and the English homepage at `/en/`. On a
visitor's first root-page view, `public/theme.js` selects English for a
non-Polish browser language. The visible `PL/EN` link stores an explicit choice
locally and always takes precedence over automatic detection. Crawlers are never
redirected, so Google reads `/` as the Polish page and keeps `/en/` as its English
alternate instead of a duplicate.

`public/assets/site.css` holds the shared foundation used by every page.
`public/assets/home.css` holds the homepage only. The Polish and English
homepages use the same structure and components. CSS, JS and HTML revalidate on
every view (`public/_headers`), so a deploy can never pair new HTML with an old
stylesheet. If a stylesheet ever needs a longer cache, rename it in the same
change.

Text uses the platform font on Apple devices and self-hosted Inter elsewhere,
the same stack as t3.codes. `public/fonts/` holds the Latin and Latin Extended
subsets of Inter from `@fontsource-variable/inter` with `OFL.txt`. The version is
in the file name, so those files are cached as immutable.

The homepage is dark only (`data-theme-lock`), because its stage is the map. The
legal and support pages keep the light theme.

The hero is a live night map of the PWR area, drawn by MapLibre at the version in
`webapp/package.json` from the same tile data as the app. It has its own look in
`scripts/night-map/look.mjs`: river, parks and lit 3D buildings, with no roads and
no text. It flies through seven real places, one of them low along the Odra (`night-map-river.js`), in `public/assets/night-map-tour.js`,
each with its own camera and its own example card.

The code is split by what it owns, in `public/assets/`:

- `night-map.js`: the stage, the moving poster, pause and when the film may start;
- `night-map-frame.js`: where the pin, the card and the map sit on the stage;
- `night-map-credit.js`: the map credit that folds into the "i" button;
- `night-map-film.js`: the map, the preflight and the tour;
- `night-map-camera.js`: where the camera is at any moment of the film;
- `night-map-markers.js`: pins and the visitor's dot;
- `night-map-tour.js`: the stops and the made-up pins.

The poster is the first frame of the film, and the live map zooms to match it at
every screen size, so the swap is a soft fade and not a jump. The first card opens
on the poster, and the poster drifts slowly on the compositor, so the page moves
from its first frame with no extra data. Data saver, 2G, weak devices, browsers
without hardware WebGL and any map failure keep that moving poster. Reduced motion
keeps it still.

The rules that keep the film smooth:

- The map loads after the page, so it never delays the poster or the text.
- Nothing plays until every tile of the loop is in memory. A preflight parks the
  hidden camera along each real flight path and waits for each view. A slow
  connection only delays the start, and after 30 seconds the page keeps the poster.
  A change of breakpoint moves the cameras, so the poster returns and the preflight
  runs again.
- Tiles are zoom 14 only, and the film turns off MapLibre's reparsing of overscaled
  tiles, so a camera zoom change never rebuilds a tile. Without that the low river
  flight dropped tiles and stuttered. The cache is also large enough to keep every tile
  of the loop.
- The preflight walks each flight in steps and flies the river pass once at full speed
  behind the poster, because steps do not load everything it needs.
- At a stop the camera turns around the pin, so the pin and its card stay still
  and the card needs no layout work per frame. The open pin is an element over the
  map (`night-map-pin.js`), so it can grow out of the map's own pin; the others are images the map draws
  (`night-map-heads.js`), so they never lag behind it. No map text means no jumps.
- Notes rest during flights. At a stop, notes and pins that would be cut by the edge
  of the frame or sit under the card step aside.
- The map only draws the top of the stage, because the headline covers the rest.
  Sharpness starts capped and drops step by step when a flight misses the display's
  frame rate. A device that still runs under 24 frames per second keeps the poster.

The page cannot choose a refresh rate: it draws at whatever rate the browser gives
it, up to 120 Hz and above if each frame fits.

Everything the map needs is in `public/map/v5/`, including vector tiles, so the page
calls no third party and `connect-src` stays `'self'`. Tiles are zoom 14 only.
`website/scripts/night-map/prepare.mjs` rebuilds the folder, and a new build needs a
new version folder because it is cached as immutable. It drops every layer and class
the look does not draw, and geometry detail below a pixel. Soft fills get half the
precision. Keep the attribution line in the hero and in the footer. In the hero it shows on
load and folds into the "i" button after five seconds: OpenStreetMap's attribution
guidelines allow that, and do not allow a credit that starts hidden or sits only
below the fold.

Posters are AVIF with a WebP fallback, one set per language because the notes are
text (`poster-<n>-pl-*`, `poster-<n>-en-*`). They are screenshots of the paused film at its first
stop, with the page hidden on top of it and black below the map: 1920x1100 at one
times pixel density, and 390x780 at two times. They must be retaken after any change
to the first stop's camera or the look, under a new file name, because `/map/` is
immutable. `POSTER` and `PIN_Y` in `night-map-frame.js` describe them.

The hero has no Google Play button yet, because the store page is a 404 for everyone
outside the closed test. Add it, pointing at the store listing, once Play production
access is granted.

Hubs are square and posts are round, so square always means a place. A hub shows a
photo with a count, or only a count. The hub photos in `public/map/hub-*.webp` are
cropped from Wikimedia Commons, and the footer credits their authors and licences.
Keep those credits while the photos are used. The counts are made up, like the posts.

The cards are examples, not real posts, and the page labels them. The
places on the cards are real, the posts on them are not. No real people or dates.
Never put the location of a real post in the map data, because deleting a post must
remove it. Write them the way people actually post: lowercase, one casual sentence,
a bit of slang. Card distances are measured from `ME` in `night-map-tour.js`, and
`tests/night-map-tour.test.mjs` checks them.

Before calling the site done, look at full-page screenshots of `/` and `/en/`
from 320 to 1920 px wide, and watch the film play, not only the first screen.

`public/brand-mark.svg` is the single source of the logo shape. Run
`npm run brand:generate` after changing it: the command rewrites
`public/brand-icon.svg`, the inverse mark, the Expo, store and notification
exports, and the web app icons.

The Worker runs before static assets on the two public hostnames. It returns a
permanent `308` from HTTP and from `www` to the canonical HTTPS apex while
preserving the path and query. Local Wrangler preview hosts pass through without
that redirect.

`/account-deletion/` is the public store deletion-request path. It mirrors the
implemented in-app deletion flow and offers an email route after uninstall;
keep it aligned with every account/data lifecycle change.

`/child-safety/` publishes the standards required for a Google Play Social app.
Keep the prohibited-content scope, in-app report path, incident response and
named child-safety contact aligned with the staffed moderation procedure.

`/privacy/` and `/terms/` contain the versioned PL/EN documents that the app
and the web app ask people to accept. `npm run check:website` (CI) checks their
versions, operator and contact. Before deployment, the owner must confirm that
the named operator, contact, actual providers, retention and app behavior
still match.

`/report/` is the way to report illegal content without an account, and
`/support/` the support page. Both use a mail link to `kontakt@be-spotted.org`.

## Local preview

From the repository root:

```bash
npm run website:dev
```

Open `http://localhost:4173`. Set `BESPOTTED_WEBSITE_PORT` only when that port
is occupied. Wrangler remains the deployment and edge-routing tool; the local
static preview deliberately avoids ports used by the API.

## Deploy

Authenticate on the release computer without pasting a token into chat:

```bash
WRANGLER_SEND_METRICS=false npx wrangler@latest login
WRANGLER_SEND_METRICS=false npx wrangler@latest whoami
WRANGLER_SEND_METRICS=false npx wrangler@latest deploy \
  --config website/wrangler.jsonc
```

The configuration attaches both `be-spotted.org` and `www.be-spotted.org` as
Custom Domains. Before deployment, run `npm run check:website` and check that
neither hostname has a conflicting CNAME record. Deploy from a clean copy of
the commit, not from a working tree with other changes. After deployment,
verify HTTPS, response headers, the mail links, the 404 response and mobile
layout from a network outside the home LAN, then add a record to
[DEPLOYMENTS.md](./DEPLOYMENTS.md).

Wrangler stores its OAuth credential outside the repository with mode 0600.
Run `npx wrangler@latest logout` when this computer should no longer manage the
Cloudflare account; never copy that credential into a project file or chat.
