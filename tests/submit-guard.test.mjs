import assert from "node:assert/strict";
import test from "node:test";

import { createSubmitGuard, isNewById } from "../src/features/spots/submitGuard.ts";

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

test("a second call during flight sends nothing", async () => {
  const guard = createSubmitGuard();
  const gate = deferred();
  let sent = 0;
  const task = async () => {
    sent += 1;
    await gate.promise;
  };
  const first = guard.run(task);
  const second = await guard.run(task);
  assert.equal(second, false);
  assert.equal(sent, 1);
  assert.equal(guard.isBusy(), true);
  gate.resolve();
  assert.equal(await first, true);
  assert.equal(guard.isBusy(), false);
});

test("the guard releases after success so a later send goes through", async () => {
  const guard = createSubmitGuard();
  let sent = 0;
  const task = async () => {
    sent += 1;
  };
  await guard.run(task);
  await guard.run(task);
  assert.equal(sent, 2);
});

test("the guard releases when the task throws", async () => {
  const guard = createSubmitGuard();
  await assert.rejects(
    guard.run(async () => {
      throw new Error("offline");
    }),
    /offline/,
  );
  assert.equal(guard.isBusy(), false);
  let sent = 0;
  assert.equal(
    await guard.run(async () => {
      sent += 1;
    }),
    true,
  );
  assert.equal(sent, 1);
});

test("the watchdog releases a request that never settles", async () => {
  const guard = createSubmitGuard({ watchdogMs: 15 });
  const hung = deferred();
  void guard.run(() => hung.promise);
  assert.equal(guard.isBusy(), true);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(guard.isBusy(), false);
  let sent = 0;
  const second = guard.run(async () => {
    sent += 1;
  });
  assert.equal(await second, true);
  assert.equal(sent, 1);
  hung.resolve();
});

test("a late settle of a timed out task does not release a newer one", async () => {
  const guard = createSubmitGuard({ watchdogMs: 10 });
  const hung = deferred();
  void guard.run(() => hung.promise);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const gate = deferred();
  const second = guard.run(() => gate.promise);
  hung.resolve();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(guard.isBusy(), true);
  gate.resolve();
  await second;
  assert.equal(guard.isBusy(), false);
});

test("release frees the guard for an unmount or screen exit", async () => {
  const states = [];
  const guard = createSubmitGuard({ onBusyChange: (busy) => states.push(busy) });
  const hung = deferred();
  void guard.run(() => hung.promise);
  guard.release();
  assert.equal(guard.isBusy(), false);
  assert.deepEqual(states, [true, false]);
  hung.resolve();
});

test("a replayed id is not new, a fresh id is", () => {
  const known = [{ id: "reply-1" }, { id: "reply-2" }];
  assert.equal(isNewById(known, { id: "reply-2" }), false);
  assert.equal(isNewById(known, { id: "reply-3" }), true);
  assert.equal(isNewById([], { id: "reply-1" }), true);
});

test("replay counting: repliesCount grows once per distinct reply id", () => {
  let replies = [];
  let repliesCount = 0;
  const apply = (reply) => {
    const delta = isNewById(replies, reply) ? 1 : 0;
    replies = [...replies, reply];
    repliesCount += delta;
  };
  apply({ id: "reply-1" });
  apply({ id: "reply-1" });
  assert.equal(repliesCount, 1);
  apply({ id: "reply-2" });
  assert.equal(repliesCount, 2);
});
