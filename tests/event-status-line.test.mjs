import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (relative) => readFileSync(new URL(`../webapp/src/${relative}`, import.meta.url), "utf8");

// An event has one status line everywhere: the tag, then the author's own
// event text beside it (outside the tag), right under the post's text.
test("an event's own text sits beside its tag, and the post view keeps one order", () => {
  const tag = read("features/spots/EventTag.tsx");
  assert.match(tag, /const note = eventNoteOf\(spot\);/);
  assert.match(tag, /<\/span>\s*\{note \? <span className="event-note">/);
  const view = read("features/spots/SpotDetailSheet.tsx");
  assert.doesNotMatch(view, /eventNoteOf|MetaLine/);
  const at = (needle) => view.indexOf(needle);
  assert.ok(at('className="detail-caption"') < at('className="detail-event"'));
  assert.ok(at('className="detail-event"') < at("<SpotMedia"));
  assert.ok(at("<SpotMedia") < at("detail-safety") && at("detail-safety") < at('className="detail-meta"'));
});
