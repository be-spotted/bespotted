import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { backStep, layersOf, nextBackStack, NO_LAYERS } = await import(
  "../src/features/map/navigation/backStack.ts"
);
const { PANEL_KEYS } = await import("../src/features/map/navigation/panelExclusivity.ts");

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const view = (sheet = null, spot = null, topic = null) => ({ spot, sheet, topic });
const topicView = (topic, spot = null) => view(null, spot, topic);
const MAP = view();
const sameView = (a, b) => a.spot === b.spot && a.sheet === b.sheet && a.topic === b.topic;

// Drives the stack the way useBackStack does: each step is the next shown
// view, a back action or a reset, and a restored view is shown as is.
// `search` is the query a search result was picked with; `searchShown` is the
// query of a search the stack opened again.
const navigator = () => {
  let stack = [];
  let shown = MAP;
  let searchShown = null;
  const go = (next, { back = false, reset = false, query = null } = {}) => {
    const transition = { previous: shown, next, back, reset, search: query !== null };
    const result = nextBackStack(stack, transition, { layers: shown, search: query });
    stack = result.stack;
    shown = result.restore ? result.restore.layers : next;
    searchShown = result.restore ? result.restore.search : null;
    return api;
  };
  // A back action closes the top layer: the sheet, then the post, then the topic list.
  const back = () => {
    if (shown.sheet !== null) return go({ ...shown, sheet: null }, { back: true });
    if (shown.spot !== null) return go({ ...shown, spot: null }, { back: true });
    return go(MAP, { back: true });
  };
  const api = {
    open: (next) => go(next),
    pick: (next, query) => go(next, { query }),
    back,
    closeOther: (next = MAP) => go(next),
    reset: (next) => go(next, { reset: true }),
    get shown() {
      return shown;
    },
    get depth() {
      return stack.length;
    },
    get searchShown() {
      return searchShown;
    },
  };
  return api;
};

const expectShown = (nav, expected) => assert.deepEqual(nav.shown, expected);

test("back from a post opened from a notification returns to the notifications", () => {
  const nav = navigator().open(view("notifications")).open(view(null, "p1"));
  nav.back();
  expectShown(nav, view("notifications"));
  nav.back();
  expectShown(nav, MAP);
  assert.equal(nav.depth, 0);
});

test("notification, post, author profile: back walks the same way back", () => {
  const nav = navigator().open(view("notifications")).open(view(null, "p1"));
  nav.open(view("profile:a", "p1"));
  nav.back();
  expectShown(nav, view(null, "p1"));
  nav.back();
  expectShown(nav, view("notifications"));
  nav.back();
  expectShown(nav, MAP);
});

test("notification to a profile returns to the notifications", () => {
  const nav = navigator().open(view("notifications")).open(view("profile:a"));
  nav.back();
  expectShown(nav, view("notifications"));
});

test("saved, then a post, returns to saved", () => {
  const nav = navigator().open(view("saved")).open(view(null, "p1"));
  nav.back();
  expectShown(nav, view("saved"));
});

test("a chat, then the person's profile, returns to the chat", () => {
  const nav = navigator().open(view("messages")).open(view("profile:a"));
  nav.back();
  expectShown(nav, view("messages"));
  nav.back();
  expectShown(nav, MAP);
});

test("a profile, one of its posts, back returns to the profile", () => {
  const nav = navigator().open(view("profile:a")).open(view(null, "p1"));
  nav.back();
  expectShown(nav, view("profile:a"));
});

test("profile, follower's profile, back and back", () => {
  const nav = navigator().open(view("profile:a")).open(view("profile:b"));
  nav.back();
  expectShown(nav, view("profile:a"));
  nav.back();
  expectShown(nav, MAP);
});

test("own profile, saved, a post: back returns through saved to the profile", () => {
  const nav = navigator().open(view("profile:me")).open(view("saved")).open(view(null, "p1"));
  nav.back();
  expectShown(nav, view("saved"));
  nav.back();
  expectShown(nav, view("profile:me"));
  nav.back();
  expectShown(nav, MAP);
});

test("feed post, author profile over it, back and back", () => {
  const nav = navigator().open(view(null, "p1")).open(view("profile:a", "p1"));
  assert.equal(nav.depth, 0);
  nav.back();
  expectShown(nav, view(null, "p1"));
  nav.back();
  expectShown(nav, MAP);
});

test("a profile over a post, then another profile: back brings the first one back over the post", () => {
  const nav = navigator().open(view(null, "p1")).open(view("profile:a", "p1")).open(view("profile:b", "p1"));
  nav.back();
  expectShown(nav, view("profile:a", "p1"));
  nav.back();
  expectShown(nav, view(null, "p1"));
  nav.back();
  expectShown(nav, MAP);
});

test("profile, its post, the author's profile again: back retraces each step", () => {
  const nav = navigator().open(view("profile:a")).open(view(null, "p1")).open(view("profile:a", "p1"));
  nav.back();
  expectShown(nav, view(null, "p1"));
  nav.back();
  expectShown(nav, view("profile:a"));
});

test("a post swapped for another from the feed is replaced in place", () => {
  const nav = navigator().open(view(null, "p1")).open(view(null, "p2"));
  nav.back();
  expectShown(nav, MAP);
  const fromNotifications = navigator().open(view("notifications")).open(view(null, "p1")).open(view(null, "p2"));
  fromNotifications.back();
  expectShown(fromNotifications, view("notifications"));
});

test("the rail, the logo and the composer start fresh", () => {
  const nav = navigator().open(view("notifications")).open(view(null, "p1"));
  nav.reset(view("saved"));
  assert.equal(nav.depth, 0);
  nav.back();
  expectShown(nav, MAP);
});

test("closing a post some other way forgets the way back", () => {
  const nav = navigator().open(view("notifications")).open(view(null, "p1"));
  nav.closeOther();
  assert.equal(nav.depth, 0);
  expectShown(nav, MAP);
});

test("a back that leaves part of a newer view does not pop", () => {
  assert.equal(
    backStep({ previous: view("profile:a", "p1"), next: view(null, "p1"), top: view("notifications"), back: true, reset: false }),
    "none",
  );
  assert.equal(backStep({ previous: MAP, next: MAP, top: view("saved"), back: true, reset: false }), "none");
});

test("the stack is capped", () => {
  const nav = navigator();
  for (let index = 0; index < 50; index += 1) nav.open(view(`profile:${index}`));
  assert.equal(nav.depth, 30);
});

test("a person picked in search: back returns to the search with its query", () => {
  const nav = navigator().pick(view("profile:a"), "ann");
  assert.equal(nav.depth, 1);
  nav.back();
  expectShown(nav, MAP);
  assert.equal(nav.searchShown, "ann");
  assert.equal(nav.depth, 0);
});

test("a person from search, one of their posts: back walks to the profile, then the search", () => {
  const nav = navigator().pick(view("profile:a"), "ann").open(view(null, "p1"));
  nav.back();
  expectShown(nav, view("profile:a"));
  assert.equal(nav.searchShown, null);
  nav.back();
  expectShown(nav, MAP);
  assert.equal(nav.searchShown, "ann");
});

test("a post picked in search over an open post still returns to the search", () => {
  const nav = navigator().open(view(null, "p1")).pick(view(null, "p2"), "coffee");
  nav.back();
  expectShown(nav, view(null, "p1"));
  assert.equal(nav.searchShown, "coffee");
});

test("a person picked in search over a panel brings back both", () => {
  const nav = navigator().open(view("notifications")).pick(view("profile:a"), "ann");
  nav.back();
  expectShown(nav, view("notifications"));
  assert.equal(nav.searchShown, "ann");
});

test("a search result closed some other way, or a fresh start, forgets the search", () => {
  const closed = navigator().pick(view("profile:a"), "ann").closeOther();
  assert.equal(closed.depth, 0);
  const reset = navigator().pick(view("profile:a"), "ann").reset(view("saved"));
  assert.equal(reset.depth, 0);
  reset.back();
  assert.equal(reset.searchShown, null);
});

test("search results that open a list return to the search through a back action", () => {
  const searchReturn = source("webapp/src/features/map/controller/useSearchReturn.ts");
  assert.match(searchReturn, /kind === "profile" \|\| suggestion\.kind === "spot"\) latest\.current\.rememberSearchPick\(query\)/);
  assert.match(searchReturn, /if \(back\) reopenSearch\(latest\.current, list\.query\)/);
  assert.match(source("webapp/src/features/map/SpotGroupFeed.tsx"), /ctx\.navigateBack\(ctx\.closeSpotGroup\)/);
  assert.match(source("webapp/src/features/map/controller/useEscapeChain.ts"), /searchListReturn === "topic"\) return c\.closeTopicHub/);
  assert.match(source("src/features/map/navigation/panelHistoryDepth.ts"), /!!c\.searchListReturn/);
  assert.match(source("webapp/src/features/map/controller/backScenes.ts"), /scene\.search !== null\) reopenSearch\(c, scene\.search\)/);
});

test("phone: a #tag from a post opens the topic list, back returns to the post, then to the feed", () => {
  const nav = navigator().open(view(null, "p1")).open(topicView("muzeum"));
  assert.equal(nav.depth, 1);
  nav.back();
  expectShown(nav, view(null, "p1"));
  nav.back();
  expectShown(nav, MAP);
});

test("phone: a post opened from a topic list returns to the list, then the post the tag came from", () => {
  const nav = navigator().open(view(null, "p1")).open(topicView("muzeum")).open(topicView("muzeum", "p2"));
  assert.equal(nav.depth, 1);
  nav.back();
  expectShown(nav, topicView("muzeum"));
  nav.back();
  expectShown(nav, view(null, "p1"));
});

test("phone: notifications, a post, its #tag: back walks the same way back", () => {
  const nav = navigator().open(view("notifications")).open(view(null, "p1")).open(topicView("nauka"));
  nav.back();
  expectShown(nav, view(null, "p1"));
  nav.back();
  expectShown(nav, view("notifications"));
  nav.back();
  expectShown(nav, MAP);
});

test("phone: one post swapped for another inside a topic list is replaced in place", () => {
  const nav = navigator().open(topicView("muzeum")).open(topicView("muzeum", "p1")).open(topicView("muzeum", "p2"));
  assert.equal(nav.depth, 0);
  nav.back();
  expectShown(nav, topicView("muzeum"));
});

test("phone: a topic list opened from the feed has no way back to remember", () => {
  const nav = navigator().open(topicView("muzeum"));
  assert.equal(nav.depth, 0);
  nav.back();
  expectShown(nav, MAP);
});

test("show on map forgets the way back, also with a topic list still shown", () => {
  const nav = navigator().open(view("notifications")).open(view(null, "p1")).open(topicView("nauka"));
  nav.open(topicView("nauka", "p2"));
  nav.reset(topicView("nauka"));
  assert.equal(nav.depth, 0);
  nav.back();
  expectShown(nav, MAP);
});

test("a topic layer counts in the stack checks", () => {
  assert.equal(
    backStep({ previous: view(null, "p1"), next: topicView("t"), top: null, back: false, reset: false }),
    "push",
  );
  assert.equal(
    backStep({ previous: topicView("t"), next: topicView("t", "p1"), top: null, back: false, reset: false }),
    "none",
  );
  assert.equal(
    backStep({ previous: topicView("t"), next: MAP, top: view(null, "p1"), back: true, reset: false }),
    "pop",
  );
  assert.equal(backStep({ previous: topicView("t", "p1"), next: topicView("t"), top: null, back: false, reset: false }), "none");
});

const flags = (open, spotId = null) => ({
  ...Object.fromEntries(PANEL_KEYS.map((key) => [key, open.includes(key)])),
  spotId,
  spotRequest: 0,
  draftDirty: false,
});
const ctx = (overrides = {}) => ({ selected: null, viewingProfile: null, phoneTopic: null, ...overrides });

test("a panel about to be replaced already counts as closed", () => {
  const previous = flags(["messages"]);
  const both = flags(["messages", "profile"]);
  assert.deepEqual(layersOf(ctx({ viewingProfile: { id: "b" } }), both, previous), view("profile:b"));
  const spotOverNotifications = flags(["notifications", "spot"], "p1");
  assert.deepEqual(
    layersOf(ctx({ selected: { id: "p1" } }), spotOverNotifications, flags(["notifications"])),
    view(null, "p1"),
  );
  assert.equal(sameView(layersOf(ctx(), flags([]), flags([])), NO_LAYERS), true);
});

test("a profile opened over a post keeps the post in the view", () => {
  const next = flags(["spot", "profile"], "p1");
  assert.deepEqual(
    layersOf(ctx({ selected: { id: "p1" }, viewingProfile: { id: "a" } }), next, flags(["spot"], "p1")),
    view("profile:a", "p1"),
  );
});

test("every back control goes through the back stack", () => {
  const backs = [
    ["webapp/src/features/spots/SpotDetailSheet.tsx", /navigateBack\(ctx\.closeSpotDetail\)/],
    ["webapp/src/features/settings/NotificationsSheet.tsx", /navigateBack\(\(\) => ctx\.setNotificationsOpen\(false\)\)/],
    ["webapp/src/features/profile/SavedSpotsSheet.tsx", /navigateBack\(ctx\.closeSavedSpots\)/],
    ["webapp/src/features/profile/ProfileSheet.tsx", /navigateBack\(\(\) => ctx\.setProfileOpen\(false\)\)/],
    ["webapp/src/features/messages/MessagesSheet.tsx", /navigateBack\(ctx\.closeMessages\)/],
    ["webapp/src/features/settings/SettingsSheet.tsx", /ctx\.navigateBack\(/],
    ["webapp/src/features/map/controller/useEscapeChain.ts", /navigateBack\(handler\)/],
    ["webapp/src/features/map/controller/usePanelHistory.ts", /navigateBack\(handler\)/],
  ];
  for (const [path, pattern] of backs) assert.match(source(path), pattern, path);
  assert.match(source("webapp/src/features/shell/NavRail.tsx"), /closePanels = \(ctx: MapCtx\) => \{\n  ctx\.resetBackStack\(\);/);
  assert.match(source("src/features/map/navigation/panelHistoryDepth.ts"), /return c\.backDepth \+ steps/);
});

test("the phone topic layer comes from the source, not the panel flags", () => {
  assert.deepEqual(layersOf(ctx({ phoneTopic: "nauka" }), flags([]), flags([])), topicView("nauka"));
  assert.deepEqual(
    layersOf(ctx({ phoneTopic: "nauka", selected: { id: "p1" } }), flags(["spot"], "p1"), flags([])),
    topicView("nauka", "p1"),
  );
});

test("phone navigation is wired through the shared rules", () => {
  assert.match(source("webapp/src/features/spots/SpotDetailSheet.tsx"), /onClick=\{\(\) => ctx\.showSpotOnMap\(selected\)\}/);
  const showOnMap = source("webapp/src/features/map/controller/useShowOnMap.ts");
  assert.match(showOnMap, /current\.resetBackStack\(\);\n    current\.closeSpotDetail\(\);/);
  assert.match(showOnMap, /showFeedLevel\("peek"\)/);
  assert.match(source("webapp/src/features/map/controller/useEscapeChain.ts"), /const root = phoneRootBack\(c\);/);
  assert.match(source("src/features/map/navigation/panelHistoryDepth.ts"), /!c\.wide && c\.feedSheetLevel === "full",/);
  assert.match(source("webapp/src/features/map/controller/useBackStack.ts"), /phoneTopicLayer\(c\)/);
});
