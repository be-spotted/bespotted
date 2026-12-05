import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { onMarkerTap } = await import(new URL("../webapp/src/features/map/spotNoteElement.ts", import.meta.url).href);

const fakeButton = () => {
  const handlers = {};
  let stopped = 0;
  let prevented = 0;
  return {
    addEventListener: (type, handler) => (handlers[type] = handler),
    fire: (type, event = {}) =>
      handlers[type]?.({
        button: 0,
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        detail: 1,
        timeStamp: 0,
        pointerType: "mouse",
        cancelable: true,
        preventDefault: () => (prevented += 1),
        stopPropagation: () => (stopped += 1),
        ...event,
      }),
    stopped: () => stopped,
    prevented: () => prevented,
  };
};

const marker = () => {
  const button = fakeButton();
  let taps = 0;
  onMarkerTap(button, () => (taps += 1));
  return { button, taps: () => taps };
};

test("a finger tap opens the marker and sends the map no mousedown", () => {
  const { button, taps } = marker();
  button.fire("pointerdown", { pointerType: "touch", clientX: 100, clientY: 200, timeStamp: 10 });
  button.fire("pointerup", { pointerType: "touch", clientX: 103, clientY: 202, timeStamp: 90 });
  button.fire("touchend", { timeStamp: 90 });
  assert.equal(button.prevented(), 1);
  assert.equal(taps(), 1);
});

test("a finger pan that starts on the marker leaves its touch to the map", () => {
  const { button, taps } = marker();
  button.fire("pointerdown", { pointerType: "touch", clientX: 100, clientY: 200, timeStamp: 10 });
  button.fire("pointerup", { pointerType: "touch", clientX: 160, clientY: 230, timeStamp: 400 });
  button.fire("touchend", { timeStamp: 400 });
  assert.equal(button.prevented(), 0);
  assert.equal(taps(), 0);
});

test("a mouse click opens the marker once, not on pointerup and click both", () => {
  const { button, taps } = marker();
  button.fire("pointerdown", { clientX: 100, clientY: 200, timeStamp: 10 });
  button.fire("pointerup", { clientX: 100, clientY: 200, timeStamp: 90 });
  button.fire("click", { clientX: 100, clientY: 200, timeStamp: 91 });
  assert.equal(taps(), 1);
  assert.equal(button.stopped(), 1);
});

test("a pan that starts on the marker is not a tap", () => {
  const { button, taps } = marker();
  button.fire("pointerdown", { clientX: 100, clientY: 200, timeStamp: 10 });
  button.fire("pointerup", { clientX: 160, clientY: 230, timeStamp: 400 });
  button.fire("click", { clientX: 160, clientY: 230, timeStamp: 401 });
  assert.equal(taps(), 0);
});

test("a cancelled touch, another pointer or a right button is not a tap", () => {
  const { button, taps } = marker();
  button.fire("pointerdown", { timeStamp: 10 });
  button.fire("pointercancel");
  button.fire("pointerup", { timeStamp: 50 });
  button.fire("pointerdown", { pointerId: 1, timeStamp: 100 });
  button.fire("pointerup", { pointerId: 2, timeStamp: 150 });
  button.fire("pointerdown", { button: 2, timeStamp: 200 });
  button.fire("pointerup", { timeStamp: 250 });
  assert.equal(taps(), 0);
});

test("a keyboard click always opens the marker", () => {
  const { button, taps } = marker();
  button.fire("pointerdown", { timeStamp: 10 });
  button.fire("pointerup", { timeStamp: 20 });
  button.fire("click", { detail: 0, timeStamp: 30 });
  button.fire("click", { detail: 0, timeStamp: 5000 });
  assert.equal(taps(), 3);
});
