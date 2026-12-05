// What the page gets instead of the services it would call in production.
import { HOSTS } from "./builds.mjs";
import { json, REFUSE, script } from "./network.mjs";

// clerk-js as a signed-out browser sees it once loaded: no session, no user.
// It is the least the Clerk SDK and the app's gate read. Real sign-in needs
// Google and Clerk, so the member shell is not reachable this way.
const SIGNED_OUT_CLERK = `(() => {
  const client = { sessions: [], lastActiveSessionId: null, signIn: {}, signUp: {}, reload: async () => client };
  const resources = { client, session: null, user: null, organization: null };
  window.Clerk = {
    ...resources,
    loaded: false,
    version: "e2e",
    async load() { this.loaded = true; },
    addListener(listener) { listener(resources); return () => {}; },
    on() {},
    off() {},
    async setActive() {},
  };
})();`;

export const MISSING_SPOT_ID = "00000000-0000-4000-8000-000000000000";

const clerk = {
  host: HOSTS.clerk,
  answer: (request, url) => (request.method === "GET" && url.pathname.endsWith(".browser.js") ? script(SIGNED_OUT_CLERK) : REFUSE),
};

// A guest only reads, except recording public post views. Any other write to
// the API from these scenarios is a bug in the app or in the test, and fails
// the run.
const api = (reads, { allowGuestViews = false } = {}) => ({
  host: HOSTS.api,
  answer(request, url) {
    if (allowGuestViews && request.method === "POST" && url.pathname === "/api/public/spots/views") {
      return { status: 204, type: "text/plain", body: "" };
    }
    if (request.method !== "GET") return REFUSE;
    for (const [pattern, answer] of reads) {
      if (pattern.test(url.pathname)) return typeof answer === "function" ? answer(url) : answer;
    }
    return json(404, { error: "Nie znaleziono", code: "not_found", retryable: false });
  },
});

// A map style with no tile source: the map starts and draws a plain ground,
// with no tile server to call.
const PLAIN_STYLE = json(200, {
  version: 8,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": "#20243a" } }],
});
const tiles = { host: HOSTS.tiles, answer: () => PLAIN_STYLE };

const WROCLAW = { latitude: 51.1079, longitude: 17.0385 };
export const FEED_POST = "Planszówki w Rynku, kto wpada?";

const feedSpot = () => ({
  id: "11111111-1111-4111-8111-111111111111",
  ...WROCLAW,
  caption: FEED_POST,
  topics: "planszówki",
  isMeetup: false,
  meetupAt: null,
  authorId: "user_e2e_author",
  authorHandle: "ania",
  authorName: "Ania",
  createdAt: new Date(Date.now() - 10 * 60_000).toISOString(),
  expiresAt: new Date(Date.now() + 20 * 3_600_000).toISOString(),
  visibility: "public",
  likesCount: 2,
  repliesCount: 0,
});

// The reads a guest's first screen makes. Anything else answers 404, which
// the app treats as "not there": a missing post is the shared-link scenario.
const GUEST_READS = [
  [/^\/api\/public\/spots$/, () => json(200, [feedSpot()])],
  [/^\/api\/public\/spots\/points$/, () => json(200, { points: [], truncated: false })],
  [/^\/api\/public\/spots\/cities$/, () => json(200, { reachKm: 30, cities: [] })],
  [/^\/api\/public\/hubs$/, () => json(200, [])],
  [/^\/api\/place-hubs$/, () => json(200, [])],
];

export const guestRoutes = () => [clerk, api(GUEST_READS, { allowGuestViews: true }), tiles];
export const demoRoutes = () => [api([]), tiles];
