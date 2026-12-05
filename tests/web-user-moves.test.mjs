import assert from "node:assert/strict";
import test from "node:test";

const { userMoves } = await import(new URL("../webapp/src/features/map/userMove.ts", import.meta.url).href);

const fakeMap = () => {
  const handlers = {};
  const domHandlers = {};
  return {
    getCanvasContainer: () => ({ addEventListener: (type, handler) => (domHandlers[type] = handler) }),
    on: (type, handler) => (handlers[type] = handler),
    fire: (type, event = {}) => handlers[type]?.(event),
    wheel: (timeStamp) => domHandlers.wheel?.({ timeStamp }),
  };
};

test("a mouse-wheel zoom counts as the user's move, a programmatic move does not", () => {
  const map = fakeMap();
  const moves = userMoves(map);
  map.fire("movestart");
  assert.equal(moves.byUser(), false);
  map.wheel(performance.now());
  map.fire("movestart");
  assert.equal(moves.byUser(), true);
  map.wheel(performance.now() - 2000);
  map.fire("movestart");
  assert.equal(moves.byUser(), false);
  map.fire("movestart", { originalEvent: {} });
  assert.equal(moves.byUser(), true);
});
