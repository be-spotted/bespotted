import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { beginRender, createTracker, rawOf, unchanged } = await import(
  new URL("../webapp/src/features/map/trackedCtx.ts", import.meta.url).href
);

const ELEMENT = { type: "rendered" };

// What trackedSection does on each render of its parent: point the tracker at
// the new state, then either keep the old element or render with a new view.
function pass(tracker, props, read) {
  tracker.source = props.ctx;
  tracker.raw = rawOf(props.ctx);
  if (tracker.element && unchanged(tracker, props)) return { rendered: false, ctx: null };
  const ctx = beginRender(tracker, props);
  tracker.element = ELEMENT;
  read?.(ctx);
  return { rendered: true, ctx };
}

test("a view renders again only when a value it read changed", () => {
  const first = { selected: null, feedHeight: 300 };
  const tracker = createTracker(first);
  pass(tracker, { ctx: first }, (ctx) => ctx.selected);
  assert.equal(pass(tracker, { ctx: { ...first, feedHeight: 500 } }).rendered, false, "a value it never read");
  assert.equal(pass(tracker, { ctx: { ...first, selected: { id: "a" } } }).rendered, true, "a value it read");
});

test("reads always see the newest state, so a later handler is never stale", () => {
  const first = { count: 1 };
  const tracker = createTracker(first);
  const { ctx } = pass(tracker, { ctx: first }, () => undefined);
  tracker.source = { count: 2 };
  assert.equal(ctx.count, 2);
});

test("other props count too, and a spread of the whole state always renders", () => {
  const state = { a: 1 };
  const tracker = createTracker(state);
  pass(tracker, { ctx: state, item: "x" }, (ctx) => ctx.a);
  assert.equal(pass(tracker, { ctx: state, item: "x" }).rendered, false);
  assert.equal(pass(tracker, { ctx: state, item: "y" }, (ctx) => ({ ...ctx })).rendered, true);
  assert.equal(pass(tracker, { ctx: state, item: "y" }).rendered, true);
});

test("a row that skips keeps telling its list what it reads", () => {
  // 1. The list and a row render; only the row reads the formatter.
  const first = { selected: null, formatTime: () => "1 min" };
  const list = createTracker(first);
  const row = createTracker(first);
  const listCtx1 = pass(list, { ctx: first }, (ctx) => ctx.selected).ctx;
  pass(row, { ctx: listCtx1, item: "a" }, (ctx) => ctx.formatTime);

  // 2. A post opens: the list renders again, the row has nothing new and skips.
  const opened = { ...first, selected: { id: "p" } };
  const listCtx2 = pass(list, { ctx: opened }, (ctx) => ctx.selected).ctx;
  assert.equal(pass(row, { ctx: listCtx2, item: "a" }).rendered, false);
  assert.ok(list.read.has("formatTime"), "the skipping row registered its key with the list again");

  // 3. Only the formatter changes: the list must render, so the row is asked.
  const relabelled = { ...opened, formatTime: () => "1 min ago" };
  const step3 = pass(list, { ctx: relabelled }, (ctx) => ctx.selected);
  assert.equal(step3.rendered, true);
  assert.equal(pass(row, { ctx: step3.ctx, item: "a" }).rendered, true);
});

test("a row that spreads the state makes its list render on every change", () => {
  const first = { a: 1, b: 1 };
  const list = createTracker(first);
  const row = createTracker(first);
  const listCtx = pass(list, { ctx: first }, () => undefined).ctx;
  pass(row, { ctx: listCtx, item: "a" }, (ctx) => ({ ...ctx }));
  assert.equal(list.readAll, true);
  assert.equal(pass(list, { ctx: { ...first, b: 2 } }).rendered, true);
});

test("a key first read later is compared with the value it was read at", () => {
  // Drawn at state 1, then a child renders on its own state at state 2 and
  // reads `hover` = 2 for the first time. When `hover` goes back to its state 1
  // value, the screen shows 2, so the view must render again.
  const s1 = { selected: null, hover: 1 };
  const tracker = createTracker(s1);
  const { ctx } = pass(tracker, { ctx: s1 }, (view) => view.selected);
  const s2 = { ...s1, hover: 2 };
  assert.equal(pass(tracker, { ctx: s2 }).rendered, false);
  assert.equal(ctx.hover, 2);
  assert.equal(pass(tracker, { ctx: { ...s2, hover: 1 } }).rendered, true);
});

// Two state objects from different renders are always different and, seen
// through tracked views, always equal: comparing them is never meaningful.
test("no code compares the screen state of two renders", () => {
  const root = new URL("../webapp/src/", import.meta.url).pathname;
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const file = path.join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else if (/\.tsx?$/.test(name)) files.push(file);
    }
  };
  walk(root);
  const rules = [
    /\b\w+\.ctx\.[\w$]+\s*[!=]==\s*\w+\.ctx\b/,
    /\b(?:before|after|prev|previous|next|old|new)(?:Props)?\.ctx\b/,
    /\bmemo\(\s*function\s+\w+\s*\(\s*\{[^}]*\bctx\b[^)]*\)[\s\S]*?\}\s*,\s*\w+\s*\)/,
  ];
  const offenders = files.filter((file) => rules.some((rule) => rule.test(readFileSync(file, "utf8"))));
  assert.deepEqual(offenders.map((file) => path.relative(root, file)), []);
});

test("a closed sheet gives the focus back only when nothing else took it", async () => {
  const { focusIsFree } = await import(new URL("../webapp/src/ui/focusRestore.ts", import.meta.url).href);
  const body = { name: "body" };
  const inside = { name: "button in the sheet" };
  const sheet = { contains: (el) => el === inside };
  const search = { name: "search field" };
  assert.equal(focusIsFree(body, body, sheet), true);
  assert.equal(focusIsFree(null, body, sheet), true);
  assert.equal(focusIsFree(inside, body, sheet), true);
  assert.equal(focusIsFree(search, body, sheet), false);
});
