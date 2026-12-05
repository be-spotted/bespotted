import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { LAYER_ORDER, layerBackStep, layerDepth, openLayerKeys, topLayer } = await import(
  "../src/features/map/navigation/layerStack.ts"
);
const { mapOpenLayers } = await import("../src/features/map/navigation/mapLayers.ts");
const { NO_LAYERS } = await import("../src/features/map/navigation/backStack.ts");

const FLAGS = [
  "accountMenuOpen",
  "authPromptOpen",
  "chatOpen",
  "composer",
  "countryReturn",
  "editingSpot",
  "feedbackOpen",
  "groupOpen",
  "legalGateOpen",
  "legalOpen",
  "listOpen",
  "messagesOpen",
  "notificationsOpen",
  "placing",
  "postOpen",
  "profileEditorOpen",
  "profileOpen",
  "repliesOpen",
  "reportOpen",
  "savedSpotsOpen",
  "searchExpanded",
  "settingsOpen",
  "settingsPageOpen",
  "topicOpen",
];

const closed = () => Object.fromEntries(FLAGS.map((flag) => [flag, false]));

// What each layer's closer does to the flags, as useMapLayerBack wires it.
const CLOSE = {
  country: (f) => ({ ...f, countryReturn: false }),
  list: (f) => ({ ...f, listOpen: false }),
  topic: (f) => ({ ...f, topicOpen: false }),
  group: (f) => ({ ...f, groupOpen: false }),
  search: (f) => ({ ...f, searchExpanded: false }),
  placing: (f) => ({ ...f, placing: false, composer: false, editingSpot: false }),
  composer: (f) =>
    f.editingSpot ? { ...f, composer: false, editingSpot: false } : { ...f, composer: false, placing: true },
  replies: (f) => ({ ...f, repliesOpen: false }),
  post: (f) => ({ ...f, postOpen: false }),
  profile: (f) => ({ ...f, profileOpen: false }),
  settings: (f) => ({ ...f, settingsOpen: false, settingsPageOpen: false }),
  settingsPage: (f) => ({ ...f, settingsPageOpen: false }),
  messages: (f) => ({ ...f, messagesOpen: false, chatOpen: false }),
  chat: (f) => ({ ...f, chatOpen: false }),
  notifications: (f) => ({ ...f, notificationsOpen: false }),
  saved: (f) => ({ ...f, savedSpotsOpen: false }),
  editor: (f) => ({ ...f, profileEditorOpen: false }),
  accountMenu: (f) => ({ ...f, accountMenuOpen: false }),
  legal: (f) => ({ ...f, legalOpen: false }),
  legalGate: (f) => ({ ...f, legalGateOpen: false }),
  authPrompt: (f) => ({ ...f, authPromptOpen: false }),
  feedback: (f) => ({ ...f, feedbackOpen: false }),
  report: (f) => ({ ...f, reportOpen: false }),
};

function* subsets(items, size, start = 0, picked = []) {
  if (picked.length === size) {
    yield picked;
    return;
  }
  for (let index = start; index < items.length; index += 1) {
    yield* subsets(items, size, index + 1, [...picked, items[index]]);
  }
}

const backUntilRoot = (flags) => {
  let state = flags;
  let depth = layerDepth(mapOpenLayers(state), 0);
  const seen = [];
  while (depth > 0) {
    const key = topLayer(mapOpenLayers(state));
    seen.push(key);
    state = CLOSE[key](state);
    const next = layerDepth(mapOpenLayers(state), 0);
    assert.equal(next, depth - 1, `Back from ${key} must close exactly one layer`);
    depth = next;
  }
  assert.equal(topLayer(mapOpenLayers(state)), null);
  return seen;
};

test("every combination of up to four open layers closes one layer per Back", () => {
  let checked = 0;
  for (let size = 1; size <= 4; size += 1) {
    for (const picked of subsets(FLAGS, size)) {
      const flags = { ...closed(), ...Object.fromEntries(picked.map((flag) => [flag, true])) };
      backUntilRoot(flags);
      checked += 1;
    }
  }
  assert.ok(checked > 7000);
});

test("everything open at once closes from the top down to the map state", () => {
  const all = Object.fromEntries(FLAGS.map((flag) => [flag, true]));
  const order = backUntilRoot({ ...all, editingSpot: false });
  assert.deepEqual(order, [...LAYER_ORDER].reverse());
});

test("the bare map state has no layer, so Back leaves the app", () => {
  assert.equal(topLayer(mapOpenLayers(closed())), null);
  assert.deepEqual(openLayerKeys({}), []);
});

test("a new post's form is two steps: the form, then the pin", () => {
  const open = mapOpenLayers({ ...closed(), composer: true });
  assert.deepEqual(openLayerKeys(open), ["placing", "composer"]);
  const editing = mapOpenLayers({ ...closed(), composer: true, editingSpot: true });
  assert.deepEqual(openLayerKeys(editing), ["composer"]);
});

test("Back follows the web's Escape chain", () => {
  const at = (key) => LAYER_ORDER.indexOf(key);
  assert.equal(LAYER_ORDER[LAYER_ORDER.length - 1], "report");
  assert.ok(at("feedback") > at("authPrompt"));
  assert.ok(at("authPrompt") > at("legalGate") && at("legalGate") > at("legal"));
  assert.ok(at("editor") > at("saved") && at("saved") > at("notifications"));
  assert.ok(at("notifications") > at("chat") && at("chat") > at("messages"));
  assert.ok(at("messages") > at("settingsPage") && at("settingsPage") > at("settings"));
  assert.ok(at("settings") > at("profile"));
  assert.ok(at("profile") > at("post") && at("post") > at("replies"));
  assert.ok(at("replies") > at("composer") && at("composer") > at("placing"));
  assert.ok(at("placing") > at("search") && at("search") > at("group") && at("group") > at("topic") && at("topic") > at("list"));
  assert.ok(at("list") > at("country"));
  assert.equal(LAYER_ORDER[0], "country");
});

const profile = { spot: null, sheet: "profile:a", topic: null };
const post = { spot: "p1", sheet: null, topic: null };
const saved = { spot: null, sheet: "saved", topic: null };
const scene = (layers) => ({ layers });

test("a post opened from a profile remembers the profile, and Back shows it again", () => {
  const opened = layerBackStep([], { previous: profile, next: post, back: false, reset: false }, scene(profile));
  assert.deepEqual(opened.stack, [scene(profile)]);
  const back = layerBackStep(opened.stack, { previous: post, next: NO_LAYERS, back: true, reset: false }, scene(post));
  assert.deepEqual(back, { stack: [], restore: scene(profile) });
});

test("a close that already put back the view below is that view's pop, never a push", () => {
  const stack = [scene(profile)];
  const back = layerBackStep(stack, { previous: saved, next: profile, back: true, reset: false }, scene(saved));
  assert.deepEqual(back, { stack: [], restore: null });
});

test("nothing is pushed while handling Back, whatever the layers do", () => {
  const values = [NO_LAYERS, profile, post, saved, { spot: "p1", sheet: "profile:a", topic: null }, { spot: null, sheet: null, topic: "jazz" }];
  for (const previous of values) {
    for (const next of values) {
      for (const stack of [[], [scene(profile)], [scene(profile), scene(post)]]) {
        const result = layerBackStep(stack, { previous, next, back: true, reset: false }, scene(previous));
        assert.ok(result.stack.length <= stack.length, `${JSON.stringify(previous)} -> ${JSON.stringify(next)}`);
      }
    }
  }
});

test("a fresh start forgets the way back", () => {
  const result = layerBackStep([scene(profile)], { previous: post, next: NO_LAYERS, back: false, reset: true }, scene(post));
  assert.deepEqual(result, { stack: [], restore: null });
});
