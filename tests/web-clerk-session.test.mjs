import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { activateSession, adoptExistingSession, adoptableSessionId, removeBlockingSessions } = await import(
  new URL("../webapp/src/features/auth/clerkSession.ts", import.meta.url).href
);

const quiet = async (work) => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return await work();
  } finally {
    console.warn = warn;
  }
};

function fakeClerk({ sessions = [], last = null, token = "jwt", setActiveFails = false, reloaded } = {}) {
  const calls = { setActive: [], removed: [], reloads: 0 };
  const clerk = {
    calls,
    session: null,
    client: {
      lastActiveSessionId: last,
      sessions: sessions.map(([id, status]) => ({ id, status, remove: async () => calls.removed.push(id) })),
      reload: async () => {
        calls.reloads += 1;
        if (reloaded) Object.assign(clerk.client, reloaded);
      },
    },
    setActive: async ({ session }) => {
      calls.setActive.push(session);
      if (setActiveFails) throw new Error("setActive failed");
      clerk.session = { getToken: async () => token };
    },
  };
  return clerk;
}

test("the browser's active session is the one to adopt", () => {
  assert.equal(adoptableSessionId(undefined), null);
  assert.equal(adoptableSessionId({ lastActiveSessionId: null, sessions: [] }), null);
  assert.equal(adoptableSessionId({ lastActiveSessionId: "a", sessions: [{ id: "a", status: "active" }] }), "a");
  assert.equal(adoptableSessionId({ lastActiveSessionId: null, sessions: [{ id: "b", status: "active" }] }), "b");
  assert.equal(
    adoptableSessionId({
      lastActiveSessionId: "c",
      sessions: [
        { id: "b", status: "active" },
        { id: "c", status: "active" },
      ],
    }),
    "c",
  );
  for (const status of ["pending", "ended", "expired", "removed", "revoked", "abandoned"]) {
    assert.equal(adoptableSessionId({ lastActiveSessionId: "a", sessions: [{ id: "a", status }] }), null, status);
  }
});

test("a session counts as adopted only when it can mint a token", async () => {
  assert.equal(await activateSession(fakeClerk(), "a"), true);
  assert.equal(await activateSession(fakeClerk({ token: null }), "a"), false);
  assert.equal(await quiet(() => activateSession(fakeClerk({ setActiveFails: true }), "a")), false);
});

test("two callers adopting the same session share one setActive", async () => {
  const clerk = fakeClerk();
  const [one, two] = await Promise.all([activateSession(clerk, "s"), activateSession(clerk, "s")]);
  assert.deepEqual([one, two, clerk.calls.setActive], [true, true, ["s"]]);
});

test("after session_exists the client is asked again before adopting", async () => {
  const clerk = fakeClerk({ reloaded: { lastActiveSessionId: "s", sessions: [{ id: "s", status: "active" }] } });
  assert.equal(await adoptExistingSession(clerk, { refresh: false }), false);
  assert.equal(clerk.calls.reloads, 0);
  assert.equal(await adoptExistingSession(clerk, { refresh: true }), true);
  assert.deepEqual([clerk.calls.reloads, clerk.calls.setActive], [1, ["s"]]);
});

test("a failed client reload still lets the prompt go on", async () => {
  const clerk = fakeClerk();
  clerk.client.reload = async () => {
    throw new Error("offline");
  };
  assert.equal(await adoptExistingSession(clerk, { refresh: true }), false);
});

test("only live sessions are removed before a new Google sign-in", async () => {
  const clerk = fakeClerk({ sessions: [["a", "active"], ["p", "pending"], ["e", "ended"]] });
  await removeBlockingSessions(clerk);
  assert.deepEqual(clerk.calls.removed.sort(), ["a", "p"]);
});
