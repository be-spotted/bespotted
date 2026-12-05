import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const controller = (name) => new URL(`../webapp/src/features/map/controller/${name}`, import.meta.url).href;
const { panelHistoryDepth } = await import(new URL("../src/features/map/navigation/panelHistoryDepth.ts", import.meta.url).href);
const { escapeHandlerFor } = await import(controller("useEscapeChain.ts"));

// The composer's last step blurs the focused field.
globalThis.document ??= { activeElement: null };
globalThis.HTMLElement ??= class {};

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// The map's flags with closers that change them the way the app does.
function map(flags = {}) {
  const c = {
    wide: false,
    activeHubId: "nearby",
    feedSheetLevel: "peek",
    backDepth: 0,
    reportDraft: null,
    feedbackOpen: false,
    authPromptOpen: false,
    legalGateOpen: false,
    legalOpen: false,
    profileEditorOpen: false,
    savedSpotsOpen: false,
    notificationsOpen: false,
    messagesOpen: false,
    chatPerson: null,
    settingsOpen: false,
    settingsPage: "main",
    profileOpen: false,
    selected: null,
    replying: false,
    composer: null,
    composerDocked: false,
    composerLevel: "full",
    composerOption: null,
    searchExpanded: false,
    spotGroup: null,
    searchListReturn: null,
    countryReturn: null,
    groupRaisedList: false,
    ...flags,
  };
  Object.assign(c, {
    closeReport: () => (c.reportDraft = null),
    closeFeedback: () => (c.feedbackOpen = false),
    onCloseAuthPrompt: () => (c.authPromptOpen = false),
    setLegalGateOpen: (open) => (c.legalGateOpen = open),
    setLegalOpen: (open) => (c.legalOpen = open),
    closeProfileEditor: () => (c.profileEditorOpen = false),
    closeSavedSpots: () => (c.savedSpotsOpen = false),
    setNotificationsOpen: (open) => (c.notificationsOpen = open),
    closeChat: () => (c.chatPerson = null),
    closeMessages: () => (c.messagesOpen = false),
    setSettingsPage: (page) => (c.settingsPage = page),
    setSettingsOpen: (open) => (c.settingsOpen = open),
    setProfileOpen: (open) => (c.profileOpen = open),
    closeSpotDetail: () => (c.selected = null),
    closeReplies: () => (c.replying = false),
    raiseComposer: () => (c.composerLevel = "full"),
    setComposerOption: (option) => (c.composerOption = option),
    requestDiscardComposer: () => (c.composer = null),
    clearSearch: () => (c.searchExpanded = false),
    closeSpotGroup: () => {
      c.spotGroup = null;
      if (c.groupRaisedList) c.feedSheetLevel = "peek";
    },
    closeTopicHub: () => {
      c.activeHubId = "nearby";
      if (c.searchListReturn) {
        c.searchListReturn = null;
        c.searchExpanded = true;
      }
    },
    showFeedLevel: (level) => (c.feedSheetLevel = level),
    returnToCountry: () => (c.countryReturn = null),
  });
  return c;
}

// Walks Back the way the app does and records the depth after each press.
function depthsOnBack(c) {
  const depths = [panelHistoryDepth(c)];
  for (let guard = 0; guard < 20; guard += 1) {
    const handler = escapeHandlerFor(c);
    if (!handler) return depths;
    handler();
    depths.push(panelHistoryDepth(c));
  }
  throw new Error("Back never reached the map");
}

const scenes = {
  "list, post": { feedSheetLevel: "full", selected: { id: "a" } },
  "post, profile": { selected: { id: "a" }, profileOpen: true },
  "list, post, replies": { feedSheetLevel: "full", selected: { id: "a" }, replying: true },
  "country, city, list, group": {
    countryReturn: {},
    feedSheetLevel: "full",
    spotGroup: { id: "g" },
  },
  "search on a phone": { searchExpanded: true },
  "topic from search": { activeHubId: "topic:pwr", searchListReturn: "topic" },
  "topic over the list": { activeHubId: "topic:pwr", feedSheetLevel: "full" },
  "settings and a sub-page": { settingsOpen: true, settingsPage: "privacy" },
  "messages and a conversation": { messagesOpen: true, chatPerson: { id: "p" } },
  "notifications": { notificationsOpen: true },
  "saved": { savedSpotsOpen: true },
  "composer with an option, pin moved": {
    composer: {},
    composerOption: "time",
    composerDocked: true,
    composerLevel: "peek",
  },
  "sign-in prompt over a post": { selected: { id: "a" }, authPromptOpen: true },
  "report over a profile": { profileOpen: true, reportDraft: {} },
  "profile editor": { profileOpen: true, profileEditorOpen: true },
  "legal over settings": { settingsOpen: true, legalOpen: true },
  "feedback": { feedbackOpen: true },
};

test("every Back press on the map closes exactly one counted layer", () => {
  for (const [name, flags] of Object.entries(scenes)) {
    const depths = depthsOnBack(map(flags));
    const steps = depths.slice(1).map((depth, index) => depths[index] - depth);
    assert.ok(steps.every((step) => step === 1), `${name}: ${depths.join(" > ")}`);
    assert.equal(depths.at(-1), 0, name);
  }
});

test("a group that raised the list closes in one press, which one entry covers", () => {
  const depths = depthsOnBack(map({ feedSheetLevel: "full", spotGroup: { id: "g" }, groupRaisedList: true }));
  assert.deepEqual(depths, [2, 0]);
});

test("the views the back stack keeps count as layers", () => {
  assert.equal(panelHistoryDepth(map({ selected: { id: "a" }, backDepth: 1 })), 2);
});

test("the desktop search dropdown is not a Back layer", () => {
  assert.equal(panelHistoryDepth(map({ wide: true, searchExpanded: true })), 0);
  assert.equal(panelHistoryDepth(map({ wide: true, feedSheetLevel: "full", activeHubId: "topic:pwr" })), 0);
});

test("every flag of the Escape chain counts toward the Back depth", () => {
  const escape = source("webapp/src/features/map/controller/useEscapeChain.ts");
  const depth = source("src/features/map/navigation/panelHistoryDepth.ts");
  const chain = escape.slice(escape.indexOf("escapeHandlerFor"), escape.indexOf("phoneRootBack(c)"));
  const flags = [...chain.matchAll(/^  if \(c\.(\w+)/gm)].map((match) => match[1]);
  assert.ok(flags.length > 15);
  const counted = depth.slice(depth.indexOf("const steps"));
  for (const flag of flags) assert.match(counted, new RegExp(`c\\.${flag}\\b`), flag);
});

test("only the back history owner touches the history stack", () => {
  const owners = [
    "webapp/src/ui/Dialog.tsx",
    "webapp/src/ui/PhotoViewer.tsx",
    "webapp/src/features/map/controller/usePanelHistory.ts",
    "webapp/src/features/notifications/useWebPush.ts",
  ];
  for (const path of owners) {
    assert.doesNotMatch(source(path), /history\.(pushState|back|go|forward)\(/, path);
  }
  const runtime = source("webapp/src/lib/backHistory.ts");
  assert.equal([...runtime.matchAll(/history\.pushState\(/g)].length, 1);
});
