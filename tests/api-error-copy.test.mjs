import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { ApiRequestError, userErrorMessage } = await import("../src/lib/api/ApiRequestError.ts");

const fromBody = (body, status = 422) =>
  ApiRequestError.fromResponse(new Response(JSON.stringify(body), { status }));

test("a known reason shows English text; Polish keeps the server text", async () => {
  const error = await fromBody(
    { error: "Ten tag jest już zajęty.", code: "conflict", reason: "handle_taken" },
    409,
  );
  assert.equal(error.reason, "handle_taken");
  assert.equal(userErrorMessage(error, "fallback", "en"), "This tag is already taken.");
  assert.equal(userErrorMessage(error, "fallback", "pl"), "Ten tag jest już zajęty.");
  assert.equal(userErrorMessage(error, "fallback"), "Ten tag jest już zajęty.");
});

test("an English interface never shows the Polish server text", async () => {
  const unknownReason = await fromBody(
    { error: "Coś nowego.", code: "validation_error", reason: "brand_new" },
    400,
  );
  assert.equal(userErrorMessage(unknownReason, "Could not save.", "en"), "Could not save.");
  const oldBackend = await fromBody(
    { error: "Zbyt wiele działań.", code: "rate_limited", retryable: true },
    429,
  );
  assert.equal(
    userErrorMessage(oldBackend, "fallback", "en"),
    "Too many actions in a short time. Try again later.",
  );
  assert.equal(userErrorMessage(oldBackend, "fallback", "pl"), "Zbyt wiele działań.");
  const timeout = new ApiRequestError({ message: "Serwer nie odpowiada.", status: 0, code: "timeout" });
  assert.equal(
    userErrorMessage(timeout, "fallback", "en"),
    "The server is not responding. Try again in a moment.",
  );
});

test("an automatic rejection names the Terms rule and the appeal address", async () => {
  const rejected = await fromBody({
    error: "Nie możemy opublikować tej treści.",
    code: "moderation_blocked",
    reason: "content_rejected",
    rule: "threats_harassment",
    field: "caption",
  });
  assert.equal(rejected.rule, "threats_harassment");
  assert.equal(
    userErrorMessage(rejected, "fallback", "pl"),
    "Nie możemy opublikować tej treści. Narusza zasadę Regulaminu „Groźby, przemoc, nękanie lub nienawiść”. Jeśli uważasz, że to pomyłka, napisz na kontakt@be-spotted.org.",
  );
  assert.equal(
    userErrorMessage(rejected, "fallback", "en"),
    'We can\'t publish this. It breaks the Terms rule "Threats, violence, harassment or hate". If you think this is a mistake, email kontakt@be-spotted.org.',
  );

  const selfHarm = await fromBody({
    error: "Nie możemy opublikować tej treści. Jeśli jest Ci teraz ciężko...",
    code: "moderation_blocked",
    reason: "content_rejected_self_harm",
    rule: "self_harm_encouragement",
  });
  for (const language of ["pl", "en"]) {
    const text = userErrorMessage(selfHarm, "fallback", language);
    assert.match(text, /800 70 2222/);
    assert.match(text, /kontakt@be-spotted\.org/);
  }

  const unknownRule = await fromBody({
    error: "Nie możemy opublikować tej treści.",
    code: "moderation_blocked",
    reason: "content_rejected",
    rule: "not_a_rule",
  });
  assert.equal(unknownRule.rule, null);
  assert.equal(userErrorMessage(unknownRule, "fallback", "pl"), "Nie możemy opublikować tej treści.");
  assert.equal(userErrorMessage(unknownRule, "fallback", "en"), "We can't publish this.");
});

test("a held post is not described as rejected", async () => {
  const held = await fromBody({
    error: "Ten wpis nie jest opublikowany i czeka na przegląd moderatora.",
    code: "moderation_blocked",
    reason: "held_for_review",
  });
  assert.match(userErrorMessage(held, "fallback", "en"), /moderator will review/);
  assert.equal(
    userErrorMessage(held, "fallback", "pl"),
    "Ten wpis nie jest opublikowany i czeka na przegląd moderatora.",
  );
});

test("a post held for the moderation check says it publishes by itself", async () => {
  const message =
    "Ten wpis czeka na sprawdzenie i nie jest jeszcze widoczny. Jeśli je przejdzie, opublikujemy go sami. Nie musisz wysyłać go ponownie.";
  const held = await fromBody({ error: message, code: "moderation_blocked", reason: "awaiting_check" });
  assert.equal(userErrorMessage(held, "fallback", "pl"), message);
  assert.equal(
    userErrorMessage(held, "fallback", "en"),
    "This post is waiting for a check and is not visible yet. If it passes, we will publish it for you. You do not need to send it again.",
  );
});
