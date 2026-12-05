import assert from "node:assert/strict";
import test from "node:test";

// A computed path keeps this browser file out of the React Native globals check.
const frameModule = new URL("../webapp/src/ui/keyboardFrame.ts", import.meta.url).href;
const { keyboardFrame } = await import(frameModule);

test("no keyboard, no frame: the chat fills the screen", () => {
  assert.equal(keyboardFrame(736, { height: 736, offsetTop: 0, scale: 1 }), null);
});

test("a browser bar that hides is not a keyboard", () => {
  assert.equal(keyboardFrame(792, { height: 736, offsetTop: 0, scale: 1 }), null);
});

test("the keyboard scrolled the page up: the chat follows the visible part", () => {
  // Measured on a POCO in Chrome 158: the page moved up by 284px.
  assert.deepEqual(keyboardFrame(736, { height: 452.7, offsetTop: 284.2, scale: 1 }), { top: 284, height: 453 });
});

test("the keyboard is up and the page did not move", () => {
  assert.deepEqual(keyboardFrame(736, { height: 453, offsetTop: 0, scale: 1 }), { top: 0, height: 453 });
});

test("a pinch zoom is not a keyboard", () => {
  assert.equal(keyboardFrame(736, { height: 368, offsetTop: 100, scale: 2 }), null);
});
