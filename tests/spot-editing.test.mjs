import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { copySource } from "./support/copySource.mjs";

import { closestTtl, editedSpotTtlHours } from "../src/features/spots/spotTtl.ts";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("composer scrolls while the publish action stays in a fixed footer", () => {
  const composer = source("src/features/map/view/ComposerSheet.tsx");

  assert.match(composer, /<ScrollView[\s\S]*style=\{\{ flex: 1 \}\}/);
  assert.ok(
    composer.indexOf("</ScrollView>") < composer.indexOf("<ComposerFooter"),
    "publish button should render outside the scrolling form",
  );
  const footer = source("src/features/spots/ComposerFooter.tsx");
  assert.match(footer, /paddingBottom: 10 \+ bottomInset/);
  assert.match(footer, /mode="contained"/);
  // Publish wears the disabled look until the post has text, and while an
  // event has no photo or video, with that reason beside it (web PR 744).
  assert.match(composer, /disabled=\{ctx\.saving \|\| ctx\.photoRow\.preparing \|\| tooManyTopics \|\| !ctx\.caption\.trim\(\) \|\| needsMedia\}/);
  assert.match(composer, /const needsMedia = ctx\.isMeetup && !hasMedia;/);
  assert.match(composer, /disabledReason=\{needsMedia \? EVENT_TIME_COPY\[language\]\.needsMedia : null\}/);
  assert.match(footer, /numberOfLines=\{2\}/);
});

test("an event's time is a real start the app stores, so reminders work", () => {
  const panels = source("src/features/spots/ComposerOptionPanels.tsx");
  const menus = source("src/features/spots/composerChipMenus.ts");
  const copy = copySource();

  assert.match(panels, /set\(new Date\(time\)\.toISOString\(\)\)/);
  assert.match(panels, /<DateTimePanel/);
  assert.match(panels, /onChange: pickIso\(ctx\.setMeetupStartsAt\)/);
  assert.match(menus, /ctx\.setMeetupStartsAt\(iso\(time\)\)/);
  assert.match(source("src/features/map/screen/useMapScreenState.ts"), /\.\.\.spotDraft,/);
  assert.match(source("src/features/map/MapScreen.tsx"), /\.\.\.state,/);
  assert.match(copy, /composerMeetupSafety/);
});

test("composer has no separate topics or place fields: tags live in the text", () => {
  const composer = source("src/features/map/view/ComposerSheet.tsx");

  assert.doesNotMatch(composer, /composerTopicsLabel|composerLocationHint|SpotVisibilityField/);
  assert.match(composer, /<ComposerPlaceRow/);
  assert.match(composer, /<ComposerOptionChips/);
  assert.match(source("src/features/spots/composerChips.ts"), /key: "visibility"/);
});

test("the description field takes no spell check and keeps its focus", () => {
  const field = source("src/features/spots/ComposerCaptionField.tsx");
  const composer = source("src/features/map/view/ComposerSheet.tsx");

  assert.match(field, /spellCheck=\{false\}/);
  assert.match(field, /withinLimit\(next, text, CAPTION_MAX_LENGTH\)/);
  assert.match(field, /<MentionSuggestionList/);
  assert.doesNotMatch(field, /focusRequestKey|setTimeout/);
  assert.doesNotMatch(composer, /focusRequestKey=/);
  assert.match(composer, /ctx\.t\.composerCaptionLabel|label=\{t\.composerCaptionLabel\}/);
});

test("owners can open the editor and PATCH content plus expiry", () => {
  const detail = source("src/features/map/view/SpotDetailSheet.tsx");
  const editor = source("src/features/spots/useSpotEditor.ts");
  const server = source("backend/src/server.rs");

  assert.match(detail, /edit: act\(\(c, spot\) => c\.openSpotEditor\(spot\)\)/);
  assert.match(source("src/features/map/postDetail/postDetailMeta.ts"), /spot\.mine \|\| demo/);
  assert.match(editor, /ctx\.api\.spots\.update\(spot\.id, \{/);
  assert.match(editor, /editedSpotTtlHours\(spot, openedTtlHours\.current, ctx\.spotTtlHours\)/);
  assert.match(editor, /^\s+ttlHours,$/m);
  assert.match(editor, /caption,/);
  assert.match(editor, /ctx\.setSelected\(withMetrics\)/);
  assert.match(server, /patch\(update_spot\)\.delete\(delete_spot\)/);
});

test("owners delete posts from the editor only after confirmation", () => {
  const detail = source("src/features/map/view/SpotDetailSheet.tsx");
  const composer = source("src/features/map/view/ComposerSheet.tsx");
  const controller = source("src/features/map/composer/useSpotRemoval.ts");
  const copy = copySource();

  assert.doesNotMatch(detail, /deleteSpot\(selected\)/);
  assert.match(composer, /ctx\.confirmDeleteSpot\(editingSpot\)/);
  assert.match(controller, /alert\(t\.deletePostConfirmTitle/);
  assert.match(controller, /style: "destructive"/);
  assert.match(copy, /deletePostConfirmBody/);
});

test("own posts cannot be liked in the UI or API", () => {
  const feed = source("src/features/map/view/FeedSpotItem.tsx");
  const detail = source("src/features/map/view/SpotDetailSheet.tsx");
  const controller = source("src/features/map/feed/useSpotReactions.ts");
  const server = source("backend/src/routes/spots.rs");
  const migration = source(
    "backend/migrations/20260713020000_remove_self_likes.sql",
  );

  assert.match(feed, /<LikeButton[\s\S]*?own=\{!!item\.mine\}/);
  assert.match(feed, /if \(!item\.mine\) void ctx\.toggleLike\(item\)/);
  assert.match(detail, /like: act\(\(c, spot\) => c\.toggleLike\(spot\)\)/);
  assert.match(source("src/features/map/postDetail/PostDetailActions.tsx"), /own=\{!!spot\.mine\}/);
  assert.match(controller, /if \(spot\.mine\) return/);
  assert.match(server, /Nie możesz polubić własnego wpisu/);
  assert.match(migration, /likes\.user_id = spots\.author_id/);
});

test("a renewed expired spot returns to the feed list at once", () => {
  const editor = source("src/features/spots/useSpotEditor.ts");
  const save = editor.slice(editor.indexOf("const saveSpotEdit"));

  assert.match(
    save,
    /normalizeSpotList\(\[\s*updated,\s*\.\.\.current\.filter\(\(item\) => item\.id !== updated\.id\)/,
  );
  assert.doesNotMatch(save, /current\.map\(\(item\) => \(item\.id === updated\.id \? updated : item\)\)/);
});

test("own spots show no like button", () => {
  // The app's feed row hides it in its own LikeButton, like the web.
  const nativeLike = source("src/features/spots/actions/LikeButton.tsx");
  assert.match(nativeLike, /if \(!own\) \{[\s\S]*?return \([\s\S]*?<PostActionButton/);
  assert.match(nativeLike, /accessibilityRole="image"/);
  // The web app hides it in the one LikeButton, which keeps a fixed-width
  // place on your own content; posts and replies pass their owner to it.
  const likeButton = source("webapp/src/features/spots/actions/LikeButton.tsx");
  assert.match(likeButton, /const place = `like-place size-\$\{size\}`;/);
  // Your own content shows a quiet heart that is not a control, never an empty hole.
  assert.match(likeButton, /if \(own\) \{\s*return \(\s*<span className=\{place\}>\s*<span\s*className=\{`post-action own-thanks/);
  assert.doesNotMatch(likeButton, /aria-hidden="true" \/>;/);
  // Everyone else's heart is the bare button: no reserved width around it.
  assert.match(likeButton, /return \(\s*<PostActionButton/);
  for (const [path, own, toggle] of [
    ["webapp/src/features/map/FeedSpotItem.tsx", "!!item.mine", "toggleLike(item)"],
    ["webapp/src/features/spots/SpotDetailSheet.tsx", "!!selected.mine", "toggleLike(selected)"],
    ["webapp/src/features/spots/ReplyRow.tsx", "own", "toggleReplyLike(item)"],
  ]) {
    const code = source(path);
    const like = code.indexOf("<LikeButton");
    assert.ok(like >= 0, path);
    const tag = code.slice(like, code.indexOf("/>", like));
    assert.ok(tag.includes(`own={${own}}`) && tag.includes(toggle), `${path} passes its owner to LikeButton`);
  }
});

test("an edit sends a lifetime only when the owner picked another one", () => {
  const options = [{ hours: 1 }, { hours: 24 }, { hours: 72 }];
  const active = { expiresAt: new Date(Date.now() + 20 * 3_600_000).toISOString() };
  const opened = closestTtl(active, options);

  assert.equal(opened, 24);
  assert.equal(editedSpotTtlHours(active, opened, opened), undefined);
  assert.equal(editedSpotTtlHours(active, opened, 72), 72);
  assert.equal(editedSpotTtlHours({ expiresAt: null }, 72, 72), undefined);
});

test("saving an expired spot still renews it with the chosen lifetime", () => {
  const options = [{ hours: 1 }, { hours: 24 }, { hours: 72 }];
  const expired = { expiresAt: new Date(Date.now() - 3_600_000).toISOString() };
  const opened = closestTtl(expired, options);

  assert.equal(editedSpotTtlHours(expired, opened, opened), opened);
  assert.equal(editedSpotTtlHours(expired, opened, 72), 72);
});
