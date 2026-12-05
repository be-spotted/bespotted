import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { copySource } from "./support/copySource.mjs";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("placement warns against marking a home on mobile and web", () => {
  const copy = source("src/features/spots/spotComposerCopy.ts");

  assert.match(copy, /Nie wskazuj swojego ani cudzego domu/);
  assert.match(copy, /Don't mark your home or anyone else's/);
  for (const path of [
    "src/features/spots/ComposerPlaceRow.tsx",
    "webapp/src/features/spots/ComposerPlaceRow.tsx",
  ]) {
    assert.match(source(path), /copy\.locationPrivacy/, path);
  }
});

test("anonymous help says the author stays known to Bespotted", () => {
  const copy = copySource();

  assert.match(copy, /Bespotted zna autora/);
  assert.match(copy, /Bespotted knows the author/);
});

test("meetups carry a safety note for authors and readers", () => {
  const copy = copySource();

  assert.match(copy, /composerMeetupSafety: "Proponuj miejsca publiczne/);
  assert.match(copy, /composerMeetupSafety: "Suggest public places/);
  assert.match(copy, /meetupSafetyNote: "Spotykaj się w miejscu publicznym/);
  assert.match(copy, /meetupSafetyNote: "Meet in a public place/);
  for (const path of [
    "src/features/spots/ComposerOptionPanels.tsx",
    "webapp/src/features/spots/ComposerOptionPanels.tsx",
  ]) {
    assert.match(source(path), /safetyNote=\{.*composerMeetupSafety\}/, path);
  }
  for (const path of [
    "src/features/map/postDetail/PostView.tsx",
    "webapp/src/features/spots/SpotDetailSheet.tsx",
  ]) {
    assert.match(source(path), /meetupSafetyNote/, path);
  }
});

test("guests read public profiles in the app and on the web", () => {
  // Both show the prompt only while the backend lacks the public routes.
  const mobile = source("src/features/map/view/ProfileSheet.tsx");
  assert.match(mobile, /readOnlyGuest && ctx\.guestProfilesMissing \? \(\s*<EmptyState title=\{t\.profileGuestPrompt\}/);
  assert.doesNotMatch(mobile, /guest_profile_content/);
  assert.match(source("src/features/map/MapScreen.tsx"), /\.\.\.guestProfiles,/);
  const web = source("webapp/src/features/profile/ProfileSheet.tsx");
  assert.match(web, /ctx\.readOnlyGuest && ctx\.guestProfilesMissing \? \(\s*<EmptyState\s+title=\{t\.profileGuestPrompt\}/);
  // A guest finds people as a signed-in stranger does (owner decision,
  // 2026-11-16): the public route runs the same search with no viewer.
  assert.match(source("backend/src/ip_rate_limit.rs"), /"\/api\/public\/users\/search",\s*get\(crate::routes::profile_search::search_public_user_profiles\)/);
  assert.match(source("backend/src/routes/profile_search.rs"), /search_profiles\(state, None, query, false\)/);
});
