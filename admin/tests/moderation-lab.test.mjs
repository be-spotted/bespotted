import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("../../tests/support/ts-extension-loader.mjs", import.meta.url);

const { createLabApi } = await import("../src/moderationLab/labApi.ts");
const { decisionStops, diffText, draftRunFor, durationText, noteLines, scoreText } = await import(
  "../src/moderationLab/labModel.ts"
);
const { createApiRequest } = await import("../../src/lib/api/request.ts");

const requestAnswering = (status, body) =>
  createApiRequest({
    baseUrl: "https://api.test",
    getToken: async () => "token",
    refreshOnUnauthorized: false,
    fetchImpl: async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  });

test("a server without the lab reads as unsupported, not as an error", async () => {
  assert.equal(await createLabApi(requestAnswering(404, { error: "Not Found" })).status(), null);
  assert.equal(await createLabApi(requestAnswering(405, {})).status(), null);
  await assert.rejects(createLabApi(requestAnswering(403, { error: "Brak uprawnień", code: "forbidden" })).status());
  const status = await createLabApi(requestAnswering(200, { labVersion: 1 })).status();
  assert.equal(status.labVersion, 1);
});

test("the score counts only cases every layer decided", () => {
  assert.equal(scoreText({ passed: 3, failed: 1, unjudged: 50, unavailable: 2 }), "3 / 4 (75%)");
  assert.equal(scoreText({ passed: 0, failed: 0, unjudged: 9, unavailable: 0 }), "0 / 0");
});

test("the diff against the previous run is said in Polish", () => {
  const cases = (count) => Array.from({ length: count }, (_, index) => ({ id: String(index) }));
  assert.equal(diffText({ diff: null }), null);
  assert.equal(diffText({ diff: { previousRunId: "a", newlyFailing: [], newlyPassing: [] } }), "bez zmian względem poprzedniej");
  assert.equal(
    diffText({ diff: { previousRunId: "a", newlyFailing: cases(2), newlyPassing: cases(1) } }),
    "2 nowe porażki, 1 nowy sukces",
  );
  assert.equal(diffText({ diff: { previousRunId: "a", newlyFailing: cases(5), newlyPassing: cases(12) } }), "5 nowych porażek, 12 nowych sukcesów");
});

test("activation uses the newest finished run of exactly this draft", () => {
  const runs = [
    { id: "live", status: "running", draftNotesId: 7 },
    { id: "new", status: "done", draftNotesId: 7 },
    { id: "plain", status: "done", draftNotesId: null },
    { id: "old", status: "done", draftNotesId: 7 },
  ];
  assert.equal(draftRunFor(runs, 7)?.id, "new");
  assert.equal(draftRunFor(runs, 8), null);
  assert.equal(draftRunFor(runs, null), null);
});

test("waiting for the judge counts as stopping a post", () => {
  assert.equal(decisionStops("awaiting_judge"), true);
  assert.equal(decisionStops("published_alert"), false);
  assert.equal(decisionStops("invalid"), true);
});

test("small helpers", () => {
  assert.equal(durationText(42_400), "42 s");
  assert.equal(durationText(125_000), "2 min 5 s");
  assert.deepEqual(noteLines(["  a ", "", "  ", "b"]), ["a", "b"]);
});

test("the image tester checks a file like a post and survives an older server", async () => {
  const { checkImage, imageFileProblem, IMAGE_COPY, MAX_IMAGE_BYTES } = await import("../src/moderationLab/imageCheck.ts");
  assert.equal(imageFileProblem({ type: "image/png", size: 1024 }), null);
  assert.equal(imageFileProblem({ type: "video/mp4", size: 1024 }), IMAGE_COPY.wrongType);
  assert.equal(imageFileProblem({ type: "image/jpeg", size: MAX_IMAGE_BYTES + 1 }), IMAGE_COPY.tooBig);
  const picture = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
  assert.equal(await checkImage(requestAnswering(404, { error: "Not Found" }), picture, "a.png"), null);
  await assert.rejects(checkImage(requestAnswering(413, {}), picture, "a.png"), { message: IMAGE_COPY.proxyTooBig });
  let sent = null;
  const request = createApiRequest({
    baseUrl: "https://api.test",
    getToken: async () => "token",
    refreshOnUnauthorized: false,
    fetchImpl: async (url, init) => {
      sent = { url, init };
      return new Response(JSON.stringify({ decision: "published" }), { status: 200 });
    },
  });
  assert.equal((await checkImage(request, picture, "a.png")).decision, "published");
  assert.equal(sent.url, "https://api.test/api/admin/moderation/lab/image-check");
  assert.ok(sent.init.body instanceof FormData);
  assert.ok(sent.init.body.get("media") instanceof Blob);
});
