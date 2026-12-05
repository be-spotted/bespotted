import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

test("a sent message is not wiped by a chat poll that was already in flight", () => {
  const source = read("../src/features/messages/useMessages.ts");
  const send = source.slice(source.indexOf("const sendMessageOnce"), source.indexOf("const acceptRequest"));
  const cancelWith = send.indexOf("cancelQueries({ queryKey: withKey");
  const cancelThread = send.indexOf("cancelQueries({ queryKey: sentThreadKey");
  assert.ok(cancelWith > 0 && cancelThread > 0);
  assert.ok(send.indexOf("await Promise.all") < cancelWith);
  assert.ok(cancelWith < send.indexOf("setQueryData(withKey"));
  assert.ok(cancelThread < send.indexOf("setQueryData<DirectMessage[]>(\n        sentThreadKey"));
});

test("the chat composer keeps the phone keyboard usable", () => {
  const source = read("../webapp/src/features/messages/ChatView.tsx");
  assert.match(source, /const touchScreen = \(\) => window\.matchMedia\?\.\("\(pointer: coarse\)"\)\.matches/);
  assert.match(source, /if \(canWrite && !touchScreen\(\)\) inputRef\.current\?\.focus\(\);/);
  assert.match(source, /if \(!enterSends \|\| event\.key !== "Enter" \|\| event\.shiftKey\) return;/);
  assert.match(source, /enterKeyHint=\{enterSends \? "send" : "enter"\}/);
  assert.match(source, /closest\("button"\)\) event\.preventDefault\(\)/);
});

test("the photo viewer pinches and pans, and a pinch never swipes", () => {
  const viewer = read("../webapp/src/ui/PhotoViewer.tsx");
  const gestures = read("../webapp/src/ui/usePhotoGestures.ts");
  assert.match(viewer, /\{\.\.\.gestures\.handlers\}/);
  assert.match(viewer, /ref=\{gestures\.imageRef\}/);
  assert.match(gestures, /new Map<number, Point>\(\)/);
  assert.match(gestures, /if \(cancelled \|\| current\.multi \|\| zoom\.current\.scale > 1 \|\| !swipeable\) return;/);
  assert.match(gestures, /onPointerCancel/);
  const css = read("../webapp/src/styles/photoViewer.css");
  assert.match(css, /\.photo-viewer \{[^}]*touch-action: none;/);
});
