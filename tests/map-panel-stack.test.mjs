import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { closePanelKeys, panelsToClose } from "../src/features/map/navigation/panelStack.ts";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// The panels the app has.
const APP_KEYS = [
  "spot",
  "composer",
  "settings",
  "notifications",
  "saved",
  "profile",
  "editor",
  "feedback",
  "report",
  "legal",
];
const COVERING = ["settings", "notifications", "saved", "profile", "editor", "feedback", "report", "legal"];

const state = (open, extra = {}) => ({
  ...Object.fromEntries(APP_KEYS.map((key) => [key, open.includes(key)])),
  spotId: open.includes("spot") ? "a" : null,
  spotRequest: 0,
  draftDirty: false,
  ...extra,
});

test("a spot opened over any panel closes it", () => {
  for (const panel of COVERING) {
    assert.deepEqual(panelsToClose(state([panel]), state([panel, "spot"])), [panel], panel);
  }
});

test("a notification spot opened with settings below the notifications closes settings", () => {
  assert.deepEqual(
    panelsToClose(state(["settings", "notifications"]), state(["settings", "spot"])),
    ["settings"],
  );
});

test("a published or saved spot closes what covers it", () => {
  assert.deepEqual(
    panelsToClose(state(["composer", "feedback"]), state(["spot", "feedback"])),
    ["feedback"],
  );
});

test("starting the composer closes every panel and the spot", () => {
  for (const panel of COVERING) {
    assert.deepEqual(panelsToClose(state([panel]), state([panel, "composer"])), [panel], panel);
  }
  assert.deepEqual(
    panelsToClose(state(["spot", "profile"]), state(["spot", "profile", "composer"])).sort(),
    ["profile", "spot"],
  );
});

test("a spot over an untouched draft closes the composer", () => {
  assert.deepEqual(panelsToClose(state(["composer"]), state(["composer", "spot"])), ["composer"]);
});

test("a spot over a draft with changes keeps the composer below it", () => {
  assert.deepEqual(
    panelsToClose(
      state(["composer", "settings"], { draftDirty: true }),
      state(["composer", "settings", "spot"], { draftDirty: true }),
    ),
    ["settings"],
  );
});

test("a profile, report or legal page opened over a spot keeps the spot", () => {
  for (const panel of ["profile", "report", "legal", "settings", "notifications"]) {
    assert.deepEqual(panelsToClose(state(["spot"]), state(["spot", panel])), [], panel);
  }
});

test("another spot replaces the profile or report that covered the old one", () => {
  assert.deepEqual(
    panelsToClose(state(["spot", "profile"]), state(["spot", "profile"], { spotId: "b" })),
    ["profile"],
  );
  assert.deepEqual(
    panelsToClose(state(["spot", "report"]), state(["spot", "report"], { spotRequest: 1 })),
    ["report"],
  );
});

test("an update to the open spot, like a like, closes nothing", () => {
  assert.deepEqual(panelsToClose(state(["spot", "profile"]), state(["spot", "profile"])), []);
});

test("moving from placing to the composer form closes nothing", () => {
  assert.deepEqual(
    panelsToClose(state(["composer"], { draftDirty: true }), state(["composer"], { draftDirty: true })),
    [],
  );
});

test("closePanelKeys closes the feedback and report forms, the legal page and the composer", () => {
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
      closeFeedback: record("feedback"),
      closeReport: record("report"),
      setLegalOpen: record("legal"),
      requestDiscardComposer: record("composer"),
    },
    ["feedback", "report", "legal", "composer", "spot"],
  );
  assert.deepEqual(calls, ["feedback", "report", "legal:false", "composer", "spot"]);
});

test("the app keeps the panel stack in one hook that sees placing as the composer", () => {
  assert.match(source("src/features/map/MapScreen.tsx"), /useMapPanelStack\(ctx as MapPanelStackInput\);/);
  const hook = source("src/features/map/navigation/useMapPanelStack.ts");
  assert.match(hook, /composer: c\.composer \|\| c\.placing,/);
  assert.match(hook, /report: !!c\.reportDraft,/);
  assert.match(hook, /spotRequest: c\.spotOpenRequest,/);
  assert.match(hook, /draftDirty: c\.isDraftDirty,/);
});

test("Back on the map screen goes through the one layer stack", () => {
  const screen = source("src/features/map/MapScreen.tsx");
  assert.match(screen, /Object\.assign\(ctx, useMapLayerBack\(ctx as MapLayerBackInput\)\);/);
  assert.doesNotMatch(screen, /BackHandler\.addEventListener/);
});
