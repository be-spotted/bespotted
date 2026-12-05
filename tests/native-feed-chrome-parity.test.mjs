import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { rememberSignInReturn, takeSignInReturn } = await import("../src/features/auth/signInReturn.ts");

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("over the list only its skeleton loads, the map spinner is for the map state", () => {
  const status = read("src/features/map/view/MapStatusSection.tsx");
  assert.match(status, /ctx\.loading && ctx\.noSpots && !ctx\.fullScreenOpen && aboveSheet &&/);
});

test("the stale note says when the connection is gone", () => {
  const note = read("src/features/map/view/MapStaleNote.tsx");
  assert.match(note, /offline \? copy\.feedStaleOfflineShort : copy\.feedStaleShort/);
  assert.match(note, /offline \? copy\.feedStaleOffline : copy\.feedStale/);
  assert.match(read("src/features/map/view/MapStatusSection.tsx"), /offline=\{ctx\.feedOffline\}/);
});

test("the list header: no area note under a stale note or a topic, the topic's line, the progress line", () => {
  const section = read("src/features/map/view/FeedSection.tsx");
  assert.match(section, /ctx\.activeFeedArea && !country && !ctx\.feedStale && !topicFromHubId\(ctx\.activeHubId\)/);
  assert.match(section, /subtitle=\{mapState \? undefined : ctx\.feedHeaderSubtitle\}/);
  assert.match(section, /spotGroup \|\| mapState \? null : <FeedProgress active=\{ctx\.feedRefreshing\}/);
  assert.match(read("src/features/map/MapScreen.tsx"), /feedRefreshing: spotFeed\.feedRefreshing && feedSheet\.feedSheetLevel !== "peek"/);
  assert.match(read("src/features/map/view/FeedSwitcher.tsx"), /\{subtitle \? \(/);
  const fields = read("src/features/map/view/sectionFields.ts");
  for (const field of ["feedHeaderSubtitle", "feedRefreshing", "feedStale"]) assert.match(fields, new RegExp(`  ${field}: "value",`));
});

test("a guest sees when this device accepted the rules", () => {
  for (const path of ["src/features/map/view/SettingsPrivacyPage.tsx", "src/features/map/view/LegalSheet.tsx"]) {
    assert.match(read(path), /ctx\.readOnlyGuest \? ctx\.guestLegalAcceptedAt : ctx\.legalAcceptedAt/, path);
  }
  assert.match(read("src/features/onboarding/AnalyticsConsentPrompt.tsx"), /JSON\.stringify\(deviceLegalRecord\(\{\}\)\)\);\n\s+noteDeviceLegalSaved\(\);/, "the first-run card's date shows in the same session");
  assert.match(read("src/features/map/legal/guestLegalAcceptance.ts"), /\}, \[readOnlyGuest, saves, storage\]\);/);
});

test("signing in from an open post comes back to it once", () => {
  rememberSignInReturn("spot-1");
  assert.equal(takeSignInReturn(), "spot-1");
  assert.equal(takeSignInReturn(), null);
  rememberSignInReturn("spot-2");
  rememberSignInReturn(null);
  assert.equal(takeSignInReturn(), null, "an ask with no post open clears an older one");
  assert.match(read("src/features/map/MapScreen.tsx"), /rememberSignInReturn\(selectedIdRef\.current\)/);
  assert.match(read("src/features/map/spotDetail/useSpotDetail.ts"), /const back = readOnlyGuest \? null : takeSignInReturn\(\);/);
});
