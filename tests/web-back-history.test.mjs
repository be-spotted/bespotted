import assert from "node:assert/strict";
import test from "node:test";

const { popped, settle, startStack } = await import(
  new URL("../webapp/src/lib/historyStack.ts", import.meta.url).href
);

// A tab with Chrome's history manipulation intervention: a push made without
// a user activation since the last history navigation marks the entry it was
// made from, and a real Back press skips marked entries. Entry 0 is the site
// that was open before the app. Nothing un-marks an entry, which is stricter
// than Chrome.
function tab(initialState = null, below = []) {
  const entries = [{ app: false }, ...below.map((state) => ({ app: true, state })), { app: true, state: initialState }];
  let at = entries.length - 1;
  let activated = false;
  const pops = [];
  return {
    entries,
    pops,
    get at() {
      return at;
    },
    get state() {
      return entries[at].state;
    },
    get left() {
      return !entries[at].app;
    },
    activate() {
      activated = true;
    },
    replaceState(state) {
      entries[at].state = state;
    },
    pushState(state) {
      if (!activated) entries[at].skipped = true;
      entries.splice(at + 1);
      entries.push({ app: true, state });
      at += 1;
      activated = false;
    },
    traverse(to) {
      if (to < 0 || to >= entries.length) return;
      at = to;
      activated = false;
      if (entries[at].app) pops.push(entries[at].state);
    },
    go(delta) {
      this.traverse(at + delta);
    },
    // The Back button: the previous entry that is not marked.
    back() {
      let to = at - 1;
      while (to > 0 && entries[to].skipped) to -= 1;
      this.traverse(to);
    },
    forward() {
      this.traverse(at + 1);
    },
  };
}

// The app: layers in the order they opened. A layer's weight is how many
// layers one tap opened at once (a group that also raised the list).
function app({ marker = null, below = [], layers = [] } = {}) {
  const browser = tab(marker ? { bespottedBack: marker } : null, below.map((i) => ({ bespottedBack: { s: marker.s, i } })));
  let stack = startStack("new", marker);
  if (!marker) browser.replaceState({ bespottedBack: { s: stack.session, i: 0 } });
  const shown = [...layers];
  let activations = 0;
  let openBefore = 0;
  const open = () => shown.reduce((sum, layer) => sum + layer.weight, 0);
  const closeTop = () => {
    const top = shown.pop();
    top?.onClose?.(shown);
  };
  const run = ({ state, command }) => {
    stack = state;
    if (!command) return false;
    if (command.kind === "close") closeTop();
    else if (command.kind === "go") browser.go(command.delta);
    else browser.pushState({ bespottedBack: { s: stack.session, i: command.index } });
    return true;
  };
  // Pop events and the settle timer, until the history is in line.
  const flush = () => {
    for (let guard = 0; guard < 50; guard += 1) {
      if (browser.left) return;
      const pop = browser.pops.shift();
      if (pop !== undefined) {
        run(popped(stack, pop?.bespottedBack ?? null, open(), activations));
        continue;
      }
      if (!run(settle(stack, open(), { count: activations, active: true, openBefore }))) return;
    }
    throw new Error("the history did not settle");
  };
  const tap = (change = () => {}) => {
    activations += 1;
    openBefore = open();
    browser.activate();
    change(shown);
    flush();
  };
  const api = {
    browser,
    shown,
    names: () => shown.map((layer) => layer.name),
    open: (name, extra = {}) => {
      tap((layers) => layers.push({ name, weight: 1, ...extra }));
      return api;
    },
    openWithoutTap: (name, extra = {}) => {
      shown.push({ name, weight: 1, ...extra });
      flush();
      return api;
    },
    tap,
    // A close that is not Back: the header back or X (a tap), Escape (no
    // activation), a save.
    closeByTap: (count = 1) => tap((layers) => layers.splice(layers.length - count)),
    closeByEscape: () => {
      shown.pop();
      flush();
    },
    back: () => {
      browser.back();
      flush();
      return api;
    },
    forward: () => {
      browser.forward();
      flush();
      return api;
    },
    start: () => {
      flush();
      return api;
    },
  };
  return api;
}

// Back closes the top layer each time and leaves the site only from the map.
function backToLeave(session, expectedTops) {
  for (const name of expectedTops) {
    assert.equal(session.browser.left, false, `left the site before closing ${name}`);
    assert.equal(session.names().at(-1), name);
    session.back();
  }
  assert.deepEqual(session.names(), []);
  assert.equal(session.browser.left, false, "the map is shown once before leaving");
  session.back();
  assert.equal(session.browser.left, true);
}

test("the model catches the old bug: a push while handling Back leaves the site", () => {
  const browser = tab({});
  browser.activate();
  browser.pushState({ n: 1 });
  browser.activate();
  browser.back();
  browser.pushState({ n: 1 });
  browser.back();
  assert.equal(browser.left, true);
});

test("list, post, Back, Back returns to the map, and only then Back leaves", () => {
  backToLeave(app().open("list").open("post"), ["post", "list"]);
});

test("map, post, profile: each Back closes one layer", () => {
  backToLeave(app().open("post").open("profile"), ["profile", "post"]);
});

test("any depth and order of layers takes one Back each", () => {
  const names = ["list", "post", "profile", "settings", "page", "search", "photo"];
  for (let depth = 1; depth <= names.length; depth += 1) {
    const session = app();
    const opened = names.slice(0, depth);
    for (const name of opened) session.open(name);
    backToLeave(session, [...opened].reverse());
  }
});

test("opening after Back pushes again, one entry per layer", () => {
  const session = app().open("list").open("post").back().open("hub").open("post");
  backToLeave(session, ["post", "hub", "list"]);
});

test("one tap that opens two layers is one entry: Back closes both", () => {
  const session = app().open("list").open("group", { weight: 2 });
  assert.equal(session.browser.entries.length, 4);
  backToLeave(session, ["group", "list"]);
});

test("a layer that opened without a tap still closes with Back, one at a time", () => {
  const session = app().open("list").open("post").openWithoutTap("dialog");
  backToLeave(session, ["dialog", "post", "list"]);
});

test("a header back or X is followed by Back to the map, then out", () => {
  const session = app().open("list").open("post");
  session.closeByTap();
  assert.deepEqual(session.names(), ["list"]);
  backToLeave(session, ["list"]);
});

test("Escape closes without a user activation and the stack stays in line", () => {
  const session = app().open("list").open("post").open("profile");
  session.closeByEscape();
  session.closeByEscape();
  backToLeave(session, ["list"]);
});

test("a close of several layers at once (show on map) leaves no empty entries", () => {
  const session = app().open("list").open("post").open("profile");
  session.closeByTap(3);
  assert.equal(session.browser.at, 1);
  backToLeave(session, []);
});

test("Forward onto a closed layer does nothing and costs no extra Back", () => {
  const session = app().open("list").open("post").back();
  session.forward();
  assert.deepEqual(session.names(), ["list"]);
  backToLeave(session, ["list"]);
});

test("Back on a composer with a draft asks first, and Back again keeps the composer", () => {
  const alert = (layers) =>
    layers.push({ name: "composer", weight: 1, onClose: alert }) &&
    layers.push({ name: "alert", weight: 1 });
  const session = app().open("list").open("composer", { onClose: alert });
  session.back();
  assert.deepEqual(session.names(), ["list", "composer", "alert"]);
  session.back();
  assert.deepEqual(session.names(), ["list", "composer"]);
  session.back();
  assert.deepEqual(session.names(), ["list", "composer", "alert"]);
  session.tap((layers) => layers.splice(1));
  backToLeave(session, ["list"]);
});

test("a deep link shows the post; after the first tap Back goes to the map", () => {
  const session = app({ layers: [{ name: "post", weight: 1 }] }).start();
  assert.equal(session.browser.entries.length, 2, "nothing is pushed without a tap");
  session.tap();
  backToLeave(session, ["post"]);
});

test("a deep link with a layer opened on the first tap: Back closes that layer, then the post", () => {
  const session = app({ layers: [{ name: "post", weight: 1 }] }).start().open("prompt");
  backToLeave(session, ["prompt", "post"]);
});

test("a deep link with a group opened on the first tap: one Back closes the group, one the post", () => {
  const session = app({ layers: [{ name: "post", weight: 1 }] }).start().open("group", { weight: 2 });
  backToLeave(session, ["group", "post"]);
});

test("a reload on a layer shows the map and Back then leaves", () => {
  const session = app({ marker: { s: "old", i: 2 }, below: [0, 1] }).start();
  assert.equal(session.browser.state.bespottedBack.i, 0);
  backToLeave(session, []);
});

test("a reload on a post link stays on the post's entry, with no traversal or push", () => {
  const session = app({ marker: { s: "old", i: 1 }, below: [0], layers: [{ name: "post", weight: 1 }] }).start();
  assert.equal(session.browser.at, 2);
  assert.equal(session.browser.entries.length, 3);
  backToLeave(session, ["post"]);
});

test("a reload on a layer over a post link steps back to the post's entry", () => {
  const session = app({ marker: { s: "old", i: 2 }, below: [0, 1], layers: [{ name: "post", weight: 1 }] }).start();
  assert.equal(session.browser.state.bespottedBack.i, 1);
  backToLeave(session, ["post"]);
});

test("a reload keeps the old entries usable for new layers", () => {
  const session = app({ marker: { s: "old", i: 2 }, below: [0, 1] }).start().open("list").open("post");
  backToLeave(session, ["post", "list"]);
});

test("nothing is pushed while handling Back or Forward", () => {
  const session = app().open("list").open("post").open("profile");
  const pushes = () => session.browser.entries.filter((entry) => entry.skipped).length;
  session.back().forward().back().back();
  assert.equal(pushes(), 0);
});
