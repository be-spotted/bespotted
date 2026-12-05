import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { PANEL_KEYS, closePanelKeys, panelsToClose, popstateOpensDeepLink } = await import(
  "../src/features/map/navigation/panelExclusivity.ts"
);

const flags = (...open) => Object.fromEntries(PANEL_KEYS.map((key) => [key, open.includes(key)]));

// The moderation inbox lives in the operator panel, not on the web.
const WEB_KEYS = PANEL_KEYS.filter((key) => key !== "moderation");

test("the rail also closes the feedback panel", () => {
  const rail = readFileSync(new URL("../webapp/src/features/shell/NavRail.tsx", import.meta.url), "utf8");
  const close = rail.slice(rail.indexOf("export const closePanels"), rail.indexOf("const badgeText"));
  assert.match(close, /if \(ctx\.feedbackOpen\) ctx\.closeFeedback\(\);/);
});

test("a web confirm takes focus itself so Enter does not confirm", () => {
  const host = readFileSync(new URL("../webapp/src/ui/AlertHost.tsx", import.meta.url), "utf8");
  const dialog = readFileSync(new URL("../webapp/src/ui/Dialog.tsx", import.meta.url), "utf8");
  assert.match(host, /secondary=\{cancel \? asAction\(cancel\) : undefined\}/);
  assert.match(dialog, /\(card\?\.querySelector<HTMLElement>\("\[data-autofocus\]"\) \?\? card\)\?\.focus\(\)/);
  assert.match(dialog, /tabIndex=\{-1\}/);
});

test("a spot opened over settings closes settings", () => {
  assert.deepEqual(panelsToClose(flags("settings"), flags("settings", "spot")), ["settings"]);
});

test("a spot opened over any other panel closes it", () => {
  for (const panel of ["notifications", "saved", "profile", "editor"]) {
    assert.deepEqual(panelsToClose(flags(panel), flags(panel, "spot")), [panel]);
  }
});

test("settings, notifications and saved replace everything under them", () => {
  for (const panel of ["settings", "notifications", "saved"]) {
    assert.deepEqual(
      panelsToClose(flags("spot", "profile"), flags("spot", "profile", panel)).sort(),
      ["profile", "spot"],
    );
  }
});

test("a profile opened over a spot keeps the spot, so back returns to it", () => {
  assert.deepEqual(panelsToClose(flags("spot"), flags("spot", "profile")), []);
});

test("a profile opened over settings or notifications closes them", () => {
  assert.deepEqual(panelsToClose(flags("settings"), flags("settings", "profile")), ["settings"]);
  assert.deepEqual(panelsToClose(flags("notifications"), flags("notifications", "profile")), [
    "notifications",
  ]);
});

test("the edit form stays on top of its profile", () => {
  assert.deepEqual(panelsToClose(flags("profile"), flags("profile", "editor")), []);
});

test("saving the profile swaps the edit form for the profile without closing anything", () => {
  assert.deepEqual(panelsToClose(flags("editor"), flags("profile")), []);
});

test("returning from saved to the profile closes nothing", () => {
  assert.deepEqual(panelsToClose(flags("saved"), flags("profile")), []);
});

test("panels that were already open together are left alone", () => {
  assert.deepEqual(panelsToClose(flags("spot", "profile"), flags("spot", "profile")), []);
  assert.deepEqual(panelsToClose(flags("spot", "profile"), flags("spot")), []);
});

test("two panels opened in one render do not close each other", () => {
  assert.deepEqual(panelsToClose(flags(), flags("settings", "profile")), []);
});

test("closePanelKeys uses plain setters and calls closeSpotDetail for the spot", () => {
  const calls = [];
  const record = (name) => (open) => calls.push(open === undefined ? name : `${name}:${open}`);
  closePanelKeys(
    {
      setProfileEditorOpen: record("editor"),
      setSavedSpotsOpen: record("saved"),
      setNotificationsOpen: record("notifications"),
      setSettingsOpen: record("settings"),
      setProfileOpen: record("profile"),
      closeSpotDetail: record("spot"),
    },
    ["editor", "saved", "notifications", "settings", "profile", "spot"],
  );
  assert.deepEqual(calls, [
    "editor:false",
    "saved:false",
    "notifications:false",
    "settings:false",
    "profile:false",
    "spot",
  ]);
});

test("back from a panel on a spot link does not reopen the spot", () => {
  const link = "https://app.be-spotted.org/spots/one";
  assert.equal(popstateOpensDeepLink(link, link, null), false);
  assert.equal(popstateOpensDeepLink(link, link, { bespottedPanel: true }), false);
});

test("Back or Forward onto a closed post's own entry does not reopen it", () => {
  const home = "https://app.be-spotted.org/";
  const link = "https://app.be-spotted.org/spots/one";
  const entry = { bespottedBack: { s: "tab", i: 1 } };
  assert.equal(popstateOpensDeepLink(home, link, entry), false);
  assert.equal(popstateOpensDeepLink(link, home, entry), false);
  assert.equal(popstateOpensDeepLink(link, link, { ...entry, bespottedPush: true }), true);
});

test("a real move and a repeated push click open the link", () => {
  const home = "https://app.be-spotted.org/";
  const link = "https://app.be-spotted.org/spots/one";
  assert.equal(popstateOpensDeepLink(home, link, null), true);
  assert.equal(popstateOpensDeepLink(link, link, { bespottedPush: true }), true);
});

test("a spot opened over feedback, a report or legal closes it", () => {
  for (const panel of ["feedback", "report", "legal"]) {
    assert.deepEqual(panelsToClose(flags(panel), flags(panel, "spot")), [panel], panel);
  }
});

test("starting the composer closes every panel above it, the spot too", () => {
  for (const panel of ["spot", "settings", "notifications", "saved", "profile", "editor", "feedback", "report", "legal"]) {
    assert.deepEqual(panelsToClose(flags(panel), flags(panel, "composer")), [panel], panel);
  }
});

test("a spot over an untouched draft closes the composer, a changed draft stays below", () => {
  assert.deepEqual(panelsToClose(flags("composer"), flags("composer", "spot")), ["composer"]);
  const dirty = (...open) => ({ ...flags(...open), draftDirty: true });
  assert.deepEqual(panelsToClose(dirty("composer"), dirty("composer", "spot")), []);
});

test("a report opened from a spot stays on top of it", () => {
  assert.deepEqual(panelsToClose(flags("spot"), flags("spot", "report")), []);
});

test("the spot asked for again, or another spot, closes what covers the open one", () => {
  const on = (spotId, spotRequest, ...open) => ({ ...flags("spot", ...open), spotId, spotRequest });
  assert.deepEqual(panelsToClose(on("a", 0, "profile"), on("a", 1, "profile")), ["profile"]);
  assert.deepEqual(panelsToClose(on("a", 0, "report"), on("b", 0, "report")), ["report"]);
  assert.deepEqual(panelsToClose(on("a", 0, "profile"), on("a", 0, "profile")), []);
});

test("the web panel stack watches every panel that can cover a spot", () => {
  const hook = readFileSync(
    new URL("../webapp/src/features/map/controller/usePanelExclusivity.ts", import.meta.url),
    "utf8",
  );
  for (const key of WEB_KEYS) assert.match(hook, new RegExp(`^  ${key}: `, "m"), key);
  assert.doesNotMatch(hook, /moderation/);
  assert.match(hook, /spotRequest: c\.spotOpenRequest,/);
  assert.match(hook, /draftDirty: c\.isDraftDirty,/);
});

test("messages share the right panel with the other panels", () => {
  const closed = (previous, next) => panelsToClose(previous, next).sort();
  assert.deepEqual(closed(flags("notifications"), flags("notifications", "messages")), [
    "notifications",
  ]);
  assert.deepEqual(closed(flags("messages"), flags("messages", "profile")), ["messages"]);
  assert.deepEqual(closed(flags("profile"), flags("profile", "messages")), ["profile"]);
  assert.deepEqual(closed(flags("messages"), { ...flags("messages", "spot"), spotId: "s" }), [
    "messages",
  ]);
  // A report opened from a chat sits on top of it.
  assert.deepEqual(closed(flags("messages"), flags("messages", "report")), []);
});
