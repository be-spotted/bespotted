import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

// The app's twins of the web phone bug hunt (web PRs 899, 900): what the web
// fixed in its own files, fixed again where the app has its own code.
register("./support/location-hook/loader.mjs", import.meta.url);
register("./support/memory-async-storage-loader.mjs", import.meta.url);

const { createRoot } = await import("./support/location-hook/react.mjs");
const { AppState } = await import("./support/location-hook/react-native.mjs");
const storage = (await import("./support/memoryAsyncStorage.mjs")).default;
const { textLength, withinLimit } = await import("../src/lib/text.ts");
const { keptDraftOf, parseKeptDraft } = await import("../src/features/spots/keptDraft.ts");
const { useComposerPictures } = await import("../src/features/spots/useComposerPictures.ts");
const { COMPOSER_DRAFT_KEEP_MS, COMPOSER_DRAFT_STORE, useComposerDraftMemory } = await import(
  "../src/features/map/composer/useComposerDraftMemory.ts"
);

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a caption counts an emoji once, as the server does, and stops at the limit", () => {
  assert.equal(textLength("ok 👍"), 4);
  assert.equal("ok 👍".length, 5);
  assert.equal(withinLimit("ab👍", "ab", 3), "ab👍");
  assert.equal(withinLimit("abc👍", "abc", 3), "abc");
  assert.equal(withinLimit("👍👍👍👍", "", 3), "👍👍👍");
});

test("the app's caption field counts like the server and locks while the post is sent", () => {
  const field = read("src/features/spots/ComposerCaptionField.tsx");
  assert.doesNotMatch(field, /maxLength=/);
  assert.match(field, /const change = \(next: string\) => send\(withinLimit\(next, text, CAPTION_MAX_LENGTH\)\);/);
  assert.match(field, /useMentionInput\(\{ source: mentionSource, value: text, onChange: change, inputRef \}\)/);
  assert.match(field, /onChangeText=\{change\}/);
  assert.match(field, /editable=\{!disabled\}/);
  assert.match(field, /\{textLength\(text\)\}\/\{CAPTION_MAX_LENGTH\}/);
  const sheet = read("src/features/map/view/ComposerSheet.tsx");
  assert.match(sheet, /autoFocus=\{!docked\}\n\s+disabled=\{ctx\.saving\}/);
  assert.match(sheet, /nav=\{\{ kind: "close", language, disabled: ctx\.saving, onPress: ctx\.discardComposer \}\}/);
});

test("the app's photo row cannot change what is being sent", () => {
  const row = read("src/features/spots/ComposerMediaRow.tsx");
  assert.match(row, /const locked = saving;/);
  assert.match(row, /label=\{t\.chooseMedia\} disabled=\{locked \|\| row\.full\}/);
  assert.match(row, /tone="primary" disabled=\{locked \|\| row\.full\}/);
  assert.match(row, /label=\{t\.removeMedia\} disabled=\{locked\}/);
  assert.match(row, /accessibilityState=\{\{ disabled: locked \}\}\n\s+disabled=\{locked\}/);
  assert.match(row, /locked=\{locked\}/);
  const tile = read("src/features/spots/ComposerPictureTile.tsx");
  assert.match(tile, /label=\{copy\.remove\} disabled=\{locked\}/);
  assert.match(tile, /label=\{copy\.moveEarlier\} disabled=\{locked\}/);
  assert.match(tile, /label=\{copy\.moveLater\} disabled=\{locked\}/);
});

const pictureInput = (platform) => ({
  canInteract: () => true,
  composer: false,
  composerError: null,
  demo: false,
  extraPictures: [],
  language: "en",
  mediaAsset: null,
  mediaErrorMessage: () => "",
  platform,
  saving: false,
  setComposerError: () => undefined,
  setExtraPictures: () => undefined,
  setMedia: () => undefined,
  setMediaAsset: () => undefined,
  setSnack: () => undefined,
});

test("photos still coming back from the picker hold Publish", async () => {
  let finish;
  const platform = {
    loadLimit: async () => 4,
    pick: () => new Promise((resolve) => (finish = resolve)),
    release: () => undefined,
  };
  const root = createRoot(() => useComposerPictures(pictureInput(platform)));
  root.render();
  assert.equal(root.out.preparing, false);
  const picking = root.out.choose();
  await settle();
  assert.equal(root.out.preparing, true);
  finish({ assets: [], error: null });
  await picking;
  await settle();
  assert.equal(root.out.preparing, false);

  const failing = { ...platform, pick: async () => Promise.reject(new Error("picker gone")) };
  const second = createRoot(() => useComposerPictures(pictureInput(failing)));
  second.render();
  await assert.rejects(second.out.takePhoto());
  await settle();
  assert.equal(second.out.preparing, false);
});

test("Publish waits for the photos on the app too", () => {
  const publish = read("src/features/map/composer/usePublishSpot.ts");
  assert.match(publish, /if \(saving \|\| picturesPreparing\) return;/);
  assert.match(read("src/features/map/slots/ComposerSlotState.ts"), /picturesPreparing: photoRow\.preparing,/);
  const sheet = read("src/features/map/view/ComposerSheet.tsx");
  assert.match(sheet, /disabled=\{ctx\.saving \|\| ctx\.photoRow\.preparing \|\|/);
  assert.match(sheet, /: ctx\.photoRow\.preparing\n\s+\? COMPOSER_PICTURE_COPY\[language\]\.preparing/);
});

const draft = (overrides = {}) => ({
  coordinate: [17.06, 51.11],
  placeName: null,
  caption: "Board games tonight",
  topics: "games",
  isMeetup: true,
  isAnonymous: false,
  meetupAt: "19:00",
  meetupStartsAt: "2026-11-30T18:00:00.000Z",
  ttlHours: 6,
  visibility: "public",
  media: null,
  mediaAsset: null,
  extraPictures: [],
  publishAt: null,
  ...overrides,
});

test("a kept draft is read back only when it is one", () => {
  const kept = keptDraftOf(draft());
  assert.deepEqual(parseKeptDraft(JSON.parse(JSON.stringify(kept))), kept);
  assert.equal(parseKeptDraft(null), null);
  assert.equal(parseKeptDraft({ caption: "x" }), null);
  assert.equal(parseKeptDraft({ coordinate: [1, "2"], caption: "x" }), null);
  assert.equal(parseKeptDraft({ coordinate: [1, 2], caption: "x", visibility: 3 }).visibility, "public");
});

const memoryInput = (state, calls) => ({
  composer: state.composer,
  currentUserId: state.userId ?? "user-1",
  draft: state.draft ?? draft(),
  editingSpot: null,
  isDraftDirty: state.dirty ?? true,
  legalAcceptedAt: state.legal === false ? null : "2026-11-01T00:00:00Z",
  readOnlyGuest: false,
  startPlacingAt: (place) => calls.push(["startPlacingAt", place]),
  setCaption: (value) => calls.push(["setCaption", value]),
  setTopics: (value) => calls.push(["setTopics", value]),
  setIsMeetup: (value) => calls.push(["setIsMeetup", value]),
  setIsAnonymous: (value) => calls.push(["setIsAnonymous", value]),
  setMeetupAt: (value) => calls.push(["setMeetupAt", value]),
  setMeetupStartsAt: (value) => calls.push(["setMeetupStartsAt", value]),
  setSpotTtlHours: (value) => calls.push(["setSpotTtlHours", value]),
  setSpotVisibility: (value) => calls.push(["setSpotVisibility", value]),
  setPublishAt: (value) => calls.push(["setPublishAt", value]),
});

const stored = async () => JSON.parse((await storage.getItem(COMPOSER_DRAFT_STORE)) ?? "null");

test("an open draft is written when the app leaves the screen and forgotten when the post is sent", async () => {
  storage.clear();
  const calls = [];
  const state = { composer: true };
  const root = createRoot(() => useComposerDraftMemory(memoryInput(state, calls)));
  root.render();
  await settle();
  assert.equal(await stored(), null, "typing writes nothing");
  AppState.emit("background");
  await settle();
  const kept = await stored();
  assert.equal(kept.userId, "user-1");
  assert.equal(kept.draft.caption, "Board games tonight");
  AppState.emit("active");
  state.composer = false;
  root.render();
  await settle();
  assert.equal(await stored(), null);
  root.unmount();
});

test("after the app was ended, the next start puts the draft back once", async () => {
  storage.clear();
  await storage.setItem(
    COMPOSER_DRAFT_STORE,
    JSON.stringify({ userId: "user-1", savedAt: Date.now(), draft: keptDraftOf(draft()) }),
  );
  const calls = [];
  const state = { composer: false, legal: false };
  const root = createRoot(() => useComposerDraftMemory(memoryInput(state, calls)));
  root.render();
  AppState.emit("background");
  await settle();
  assert.notEqual(await stored(), null, "a draft waiting for its restore stays");
  state.legal = true;
  root.render();
  await settle();
  assert.deepEqual(calls[0], ["startPlacingAt", [17.06, 51.11]]);
  assert.deepEqual(calls[1], ["setCaption", "Board games tonight"]);
  assert.ok(calls.some(([name, value]) => name === "setSpotTtlHours" && value === 6));
  root.render();
  await settle();
  assert.equal(calls.filter(([name]) => name === "startPlacingAt").length, 1);
  root.unmount();
});

test("a draft of another account or from yesterday is not put back", async () => {
  for (const kept of [
    { userId: "user-2", savedAt: Date.now() },
    { userId: "user-1", savedAt: Date.now() - COMPOSER_DRAFT_KEEP_MS - 1 },
  ]) {
    storage.clear();
    await storage.setItem(COMPOSER_DRAFT_STORE, JSON.stringify({ ...kept, draft: keptDraftOf(draft()) }));
    const calls = [];
    const root = createRoot(() => useComposerDraftMemory(memoryInput({ composer: false }, calls)));
    root.render();
    await settle();
    assert.deepEqual(calls, []);
    assert.equal(await stored(), null);
    root.unmount();
  }
});

test("the app wires the draft memory after the composer flow", () => {
  const screen = read("src/features/map/MapScreen.tsx");
  assert.ok(screen.indexOf("useComposerDraftMemory(ctx") > screen.indexOf("useComposerFlow(withExtras"));
});

test("Enter starts a new line in the app's chat; only Send sends", () => {
  const input = read("src/features/messages/ChatInput.tsx");
  assert.match(input, /multiline/);
  assert.doesNotMatch(input, /returnKeyType|submitBehavior|onSubmitEditing|autoFocus/);
  assert.doesNotMatch(read("src/features/messages/ChatFooter.tsx"), /onSubmit=/);
});
