import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { copySource } from "./support/copySource.mjs";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the anonymous chip is offered only for a new post and flips the draft", () => {
  const chips = source("src/features/spots/composerChips.ts");
  assert.match(chips, /if \(!editingSpot\) \{\s*chips\.push\(\{\s*key: "anonymous"/);
  assert.match(chips, /ctx\.setIsAnonymous\(\(value\) => !value\)/);
});

test("the app's composer never shows the real picture of an anonymous post, also when editing", () => {
  const composer = source("src/features/map/view/ComposerSheet.tsx");
  assert.match(composer, /const anonymous = editingSpot \? !!editingSpot\.isAnonymous : ctx\.isAnonymous;/);
  assert.match(composer, /anonymous \? \([\s\S]{0,600}?<Icon name="incognito"/);
});

test("publish sends the is_anonymous form flag", () => {
  const publish = source("src/features/spots/publishSpot.ts");

  assert.match(publish, /form\.append\("is_anonymous", String\(draft\.isAnonymous \?\? false\)\)/);
});

test("anonymous copy exists in Polish and English", () => {
  const copy = copySource();

  assert.match(copy, /composerAnonymous: "Dodaj jako anonimowy"/);
  assert.match(copy, /composerAnonymous: "Post as anonymous"/);
  assert.match(copy, /anonymousPost: "Anonimowy wpis"/);
  assert.match(copy, /anonymousPost: "Anonymous post"/);
});

test("feed and detail render anonymous authors without profile links", () => {
  const feed = source("src/features/map/view/FeedSpotItem.tsx");
  const detail = source("src/features/map/postDetail/PostView.tsx");
  const header = source("src/features/map/postDetail/PostDetailHeader.tsx");

  for (const [src, flag] of [
    [feed, "item.isAnonymous"],
    [detail, "spot.isAnonymous"],
    [header, "spot.isAnonymous"],
  ]) {
    assert.ok(src.includes(flag), `${flag} should gate the author row`);
  }
  assert.match(feed, /const anonymous = !!item\.isAnonymous/);
  assert.match(feed, /open=\{anonymous \? undefined :/);
  assert.match(detail, /handle=\{spot\.isAnonymous \? "" : handle\}/);
  // The open post's header shows the incognito mark and no profile link.
  assert.match(header, /anonymous \? \(\s*<HeaderPerson\s+picture=\{<AuthorAvatar author=\{\{ anonymous: true/);
});

test("notifications mask the actor for anonymous followed spots", () => {
  const sheet = source("src/features/notifications/notificationRowText.ts");

  assert.match(sheet, /followed_spot/);
  assert.match(sheet, /"incognito"/);
});

test("backend masks spot author in every read path and stores the flag", () => {
  const migration = source("backend/migrations/20261025000000_spot_anonymity.sql");
  const persistence = source("backend/src/routes/spot_persistence.rs");
  const helper = source("backend/src/routes/spot_anonymity.rs");

  assert.match(migration, /ADD COLUMN IF NOT EXISTS is_anonymous BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.match(persistence, /is_anonymous/);
  assert.match(helper, /SPOT_ANONYMOUS_AUTHOR_NAME: &str = "Anonimowy wpis"/);

  for (const path of [
    "backend/src/spot_cards.rs",
    "backend/src/routes/profiles.rs",
    "backend/src/routes/spot_updates.rs",
    "backend/src/routes/notifications.rs",
  ]) {
    const src = source(path);
    assert.match(src, /is_anonymous/, `${path} should select the flag`);
    assert.match(src, /Anonimowy wpis/, `${path} should mask the author name`);
  }
});
