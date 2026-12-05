import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { MAP_COPY } from "../src/features/map/mapCopy.ts";
import { createInFlightGuard } from "../src/features/map/feed/spotReactions.ts";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("opening a spot counts the request so the panel stack sees a repeat", () => {
  const detail = source("src/features/map/spotDetail/useSpotDetail.ts");
  const open = detail.slice(detail.indexOf("const openSpotDetail"), detail.indexOf("const closeSpotDetail"));
  assert.ok(open.indexOf("setSelected(spot)") < open.indexOf("setSpotOpenRequest("));
  assert.doesNotMatch(open, /setSettingsOpen|setProfileOpen|closeFeedback/);
});

test("the in-flight guard ignores a second call for the same key", async () => {
  const run = createInFlightGuard();
  let release;
  let started = 0;
  const first = run("like:a", () => {
    started += 1;
    return new Promise((resolve) => {
      release = resolve;
    });
  });
  assert.equal(await run("like:a", async () => { started += 1; }), false);
  assert.equal(await run("save:a", async () => { started += 1; }), true);
  assert.equal(await run("like:b", async () => { started += 1; }), true);
  release();
  assert.equal(await first, true);
  assert.equal(started, 3);
  assert.equal(await run("like:a", async () => { started += 1; }), true);
  assert.equal(started, 4);
});

test("the in-flight guard frees the key when the task throws", async () => {
  const run = createInFlightGuard();
  await assert.rejects(run("like:a", async () => { throw new Error("x"); }));
  assert.equal(await run("like:a", async () => undefined), true);
});

test("like and save go through the in-flight guard", () => {
  const reactions = source("src/features/map/feed/useSpotReactions.ts");
  assert.match(reactions, /guardRef\.current\(`like:\$\{spot\.id\}`/);
  assert.match(reactions, /guardRef\.current\(`save:\$\{spot\.id\}`/);
});

test("opening the editor clears the replies sheet", () => {
  const editor = source("src/features/spots/useSpotEditor.ts");
  const open = editor.slice(
    editor.indexOf("const openSpotEditor"),
    editor.indexOf("const saveSpotEdit"),
  );
  assert.match(open, /ctx\.setReplying\(null\)/);
});

test("a superseded append request still resets loadingMore", () => {
  const controller = source("src/features/map/feed/feedLoad.ts");
  const finallyBlock = controller.slice(controller.indexOf("} finally {\n        if (append) paginating = false"));
  assert.match(finallyBlock, /if \(append\) setLoadingMore\(false\);/);
  assert.doesNotMatch(
    finallyBlock.slice(0, finallyBlock.indexOf("setLoadingMore(false)")),
    /requestId === request\b/,
  );
});

test("a failed first feed load shows an error with a retry", () => {
  const controller = source("src/features/map/feed/feedLoad.ts");
  assert.match(controller, /setFeedLoadFailed\(true\)/);
  assert.match(controller, /setFeedLoadFailed\(false\)/);
  const list = source("src/features/map/view/FeedList.tsx");
  assert.match(list, /if \(failed\) return <FeedLoadError/);
  assert.match(list, /failed=\{feedLoadFailed\}[\s\S]*onRetry=\{refreshFeed\}/);
  const error = source("src/features/map/view/FeedLoadError.tsx");
  assert.match(error, /copy\.feedLoadFailed/);
  assert.match(error, /copy\.feedRetry/);
});

test("sign out is awaited and failure is shown", () => {
  const menu = source("src/features/map/view/ShellTopBar.tsx");
  assert.match(menu, /await signOutAndForget\(ctx\.clerk, ctx\.currentUserId\)/);
  const caches = source("src/features/map/account/accountCaches.ts");
  assert.match(caches, /spotCacheStoreKey\(`user:\$\{userId\}`\)/);
  assert.match(caches, /profileCacheStoreKey\(userId\)/);
  const webSettings = source("webapp/src/features/settings/SettingsSheet.tsx");
  assert.match(webSettings, /!ctx\.readOnlyGuest && ctx\.wide \? \([\s\S]*signOutAndForget\(ctx\.clerk, ctx\.currentUserId\)/);
  assert.match(source("webapp/src/features/shell/AccountMenu.tsx"), /key: "sign-out"[\s\S]*signOutAndForget\(ctx\.clerk, ctx\.currentUserId\)/);
  assert.match(menu, /catch \{\s*toast\(MAP_COPY\[ctx\.language\]\.signOutFailed\)/);
  assert.match(menu, /signOut: !!ctx\.clerk/);
});

test("new map copy exists in both languages and avoids dashes", () => {
  const keys = [
    "spotEditOnlyOwn",
    "spotEditSaved",
    "spotEditSaveFailed",
    "feedMoreFailed",
    "feedLoadFailed",
    "feedRetry",
    "signOutFailed",
  ];
  for (const key of keys) {
    for (const language of ["pl", "en"]) {
      const value = MAP_COPY[language][key];
      assert.equal(typeof value, "string", `${language}.${key}`);
      assert.notEqual(value.trim(), "");
      assert.doesNotMatch(value, new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`));
    }
    assert.notEqual(MAP_COPY.pl[key], MAP_COPY.en[key]);
  }
  assert.deepEqual(Object.keys(MAP_COPY.pl).sort(), Object.keys(MAP_COPY.en).sort());
});

test("feed, editor and sign-out messages are not hardcoded Polish", () => {
  for (const path of [
    "src/features/spots/useSpotEditor.ts",
    "src/features/map/feed/useSpotFeed.ts",
    "src/features/map/view/SettingsMainPage.tsx",
  ]) {
    assert.doesNotMatch(source(path), /"[^"\n]*[ąęłńóśźżĄĘŁŃÓŚŹŻ][^"\n]*"/, path);
  }
});

test("a failed reply send frees the cooldown for a retry", () => {
  const replies = source("src/features/map/replies/useReplies.ts");
  const catchBlock = replies.slice(replies.indexOf("} catch (error: unknown) {\n      lastReplyAttemptRef"));
  assert.match(catchBlock, /lastReplyAttemptRef\.current = 0;/);
});

test("blocking a user closes their open spot and replies", () => {
  const actions = source("src/features/map/account/useAccountActions.ts");
  const block = actions.slice(
    actions.indexOf("api.users.setBlocked"),
    actions.indexOf("const askReportTarget"),
  );
  assert.match(block, /selected\?\.authorId === userId/);
  assert.match(block, /setSelected\(null\)/);
  assert.match(block, /setReplying\(null\)/);
});

test("Feedback Back goes through the main chain", () => {
  assert.doesNotMatch(source("src/features/moderation/useFeedbackForm.ts"), /BackHandler/);
  const back = source("src/features/map/navigation/useMapLayerBack.ts");
  assert.match(back, /feedback: c\.closeFeedback,/);
  const screen = source("src/features/map/MapScreen.tsx");
  assert.ok(screen.indexOf("useFeedbackForm(ctx") < screen.indexOf("useSpotDetail(ctx"));
});

test("Android Back closes the report form before the sheets under it", () => {
  const back = source("src/features/map/navigation/useMapLayerBack.ts");
  assert.match(back, /report: c\.closeReport,/);
  assert.match(back, /report: !!c\.reportDraft,/);
  const actions = source("src/features/map/account/useAccountActions.ts");
  assert.match(actions, /\.\.\.report,/);
  assert.match(source("src/features/moderation/useReportComposer.ts"), /closeReport, openReport: setReportDraft, reportDraft,/);
});
