import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { spotIdFromDeepLinkParts, spotWebLinkFor } from "../src/lib/deepLinks.ts";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("spot deep links decode valid identifiers", () => {
  assert.equal(spotIdFromDeepLinkParts("spots", "abc%20123"), "abc 123");
  assert.equal(spotIdFromDeepLinkParts(null, "spots/spot-1"), "spot-1");
});

test("https share links resolve the same spot in the app and on the web", () => {
  const link = spotWebLinkFor("spot/1 a");
  assert.equal(link, "https://app.be-spotted.org/spots/spot%2F1%20a");
  const parsed = new URL(link);
  assert.equal(spotIdFromDeepLinkParts(parsed.hostname, parsed.pathname), "spot/1 a");
  assert.equal(spotIdFromDeepLinkParts(null, parsed.pathname), "spot/1 a");
  assert.equal(spotIdFromDeepLinkParts("app.be-spotted.org", "/profile/abc"), null);
});

test("both apps share the https link and the web app parses its own path", () => {
  const mobileConfig = source("src/lib/config.ts");
  const webConfig = source("webapp/src/lib/config.ts");
  assert.match(mobileConfig, /export const spotDeepLinkFor = spotWebLinkFor/);
  assert.match(webConfig, /spotIdFromDeepLinkParts\(null, parsed\.pathname\)/);
});

test("malformed and unrelated deep links are ignored", () => {
  assert.equal(spotIdFromDeepLinkParts("profile", "abc"), null);
  assert.equal(spotIdFromDeepLinkParts("spots", "%E0%A4%A"), null);
  assert.equal(spotIdFromDeepLinkParts("spots", null), null);
});

test("a shared post deep link is consumed once while map data refreshes", () => {
  const controller = source("src/features/map/spotDetail/useSpotDeepLink.ts");

  assert.match(controller, /deepLinkSpotRef = useRef<\{\s+eventId: number/);
  assert.match(
    controller,
    /deepLinkSpotRef\.current\?\.eventId === deepLinkEvent\.id[\s\S]*deepLinkSpotRef\.current\.handled/,
  );
  assert.match(controller, /if \(!pending \|\| pending\.handled\) return/);
  assert.doesNotMatch(controller, /pendingDeepLinkSpotIdRef/);
});

test("a shared post shown from the stored list is replaced by the server's copy", () => {
  const controller = source("src/features/map/spotDetail/useSpotDeepLink.ts");

  assert.match(controller, /if \(spot\) showDeepLinkedSpot\(spot, deepLinkEvent\.id\);/);
  assert.doesNotMatch(controller, /showDeepLinkedSpot\(spot, deepLinkEvent\.id\);\s+return;/);
  assert.match(controller, /else setSelected\(\(shown\) => \(shown\?\.id === fresh\.id \? fresh : shown\)\)/);
});

test("a new event for the same shared URL receives a new identity", () => {
  const screen = source("src/features/map/MapScreen.tsx");
  const controller = source("src/features/map/spotDetail/useSpotDetail.ts");
  const deepLink = source("src/features/map/spotDetail/useSpotDeepLink.ts");

  assert.doesNotMatch(screen, /useLinkingURL/);
  assert.match(controller, /Linking\.addEventListener\(\s*"url"/);
  assert.match(deepLink, /id: prev\.id \+ 1/);
  assert.match(controller, /Linking\.getInitialURL\(\)/);
});

test("a shared post outside the loaded feed is fetched directly", () => {
  const server = source("backend/src/server.rs");
  const publicRoutes = source("backend/src/ip_rate_limit.rs");
  const controller = source("src/features/map/spotDetail/useSpotDeepLink.ts");
  const copy = source("src/features/map/mapCopy.ts");

  assert.match(server, /"\/api\/spots\/\{id\}"[\s\S]*get\(get_spot\)/);
  assert.match(publicRoutes, /"\/api\/public\/spots\/\{id\}", get\(get_public_spot\)/);
  assert.match(controller, /\.get\(spotId, \{ guest: readOnlyGuest \}\)/);
  assert.match(controller, /const fresh = makeSpotWithMetrics\(loaded\)[\s\S]*showDeepLinkedSpot\(fresh/);
  // A 404 is gone; a lost connection or a server error is a failed load (spotFailureCopy).
  assert.match(controller, /setSnack\(MAP_COPY\[language\]\[spotFailureCopy\(error\)\]\)/);
  assert.match(copy, /Ten wpis nie jest już dostępny/);
  // The server never says a post expired, so no line claims it did.
  assert.doesNotMatch(copy, /wygasł|expired/);
});
