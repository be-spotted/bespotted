import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { ApiRequestError, isMediaRejection, userErrorMessage } = await import(
  "../src/lib/api/ApiRequestError.ts"
);

test("API moderation errors keep typed machine data and retry headers", async () => {
  const response = new Response(
    JSON.stringify({
      error: "Moderacja jest chwilowo niedostępna.",
      code: "moderation_unavailable",
      field: "caption",
      retryable: true,
    }),
    { status: 503, headers: { "Retry-After": "5" } },
  );

  const error = await ApiRequestError.fromResponse(response);

  assert.equal(error.status, 503);
  assert.equal(error.code, "moderation_unavailable");
  assert.equal(error.field, "caption");
  assert.equal(error.retryable, true);
  assert.equal(error.retryAfterSeconds, 5);
});

test("API error parser rejects unknown fields and codes", async () => {
  const response = new Response(
    JSON.stringify({
      error: "Starszy komunikat",
      code: "provider_internal_detail",
      field: "raw_model_category",
    }),
    { status: 500 },
  );

  const error = await ApiRequestError.fromResponse(response);

  assert.equal(error.message, "Starszy komunikat");
  assert.equal(error.code, null);
  assert.equal(error.field, null);
  assert.equal(error.retryAfterSeconds, null);
});

test("API parser accepts the media field and flags media rejections", async () => {
  const error = await ApiRequestError.fromResponse(
    new Response(
      JSON.stringify({
        error: "Nie możemy opublikować tej treści.",
        code: "moderation_blocked",
        field: "media",
        retryable: false,
      }),
      { status: 422 },
    ),
  );

  assert.equal(error.field, "media");
  assert.equal(isMediaRejection(error), true);
  assert.equal(
    isMediaRejection(new ApiRequestError({ message: "x", status: 422, code: "moderation_blocked", field: "caption" })),
    false,
  );
  assert.equal(isMediaRejection(new Error("x")), false);
});

test("a proxy error page is not shown as the error message", async () => {
  const page = "<!DOCTYPE html><html><head><title>502 Bad Gateway</title></head></html>";
  const html = await ApiRequestError.fromResponse(new Response(page, { status: 502 }));
  assert.equal(html.message, "HTTP 502");

  const plain = await ApiRequestError.fromResponse(new Response("Brak sesji", { status: 401 }));
  assert.equal(plain.message, "Brak sesji");
});

test("userErrorMessage keeps server and request messages and hides the rest", async () => {
  const server = await ApiRequestError.fromResponse(
    new Response(JSON.stringify({ error: "Ten wpis już nie istnieje.", code: "not_found" }), {
      status: 404,
    }),
  );
  assert.equal(userErrorMessage(server, "fallback"), "Ten wpis już nie istnieje.");

  const timeout = new ApiRequestError({
    message: "Serwer nie odpowiada.",
    status: 0,
    code: "timeout",
  });
  assert.equal(userErrorMessage(timeout, "fallback"), "Serwer nie odpowiada.");

  const proxy = await ApiRequestError.fromResponse(
    new Response("<!DOCTYPE html><html></html>", { status: 502 }),
  );
  assert.equal(userErrorMessage(proxy, "fallback"), "fallback");
  const framework = await ApiRequestError.fromResponse(
    new Response("Failed to parse the request body as JSON", { status: 400 }),
  );
  assert.equal(userErrorMessage(framework, "fallback"), "fallback");

  let parseError;
  try {
    JSON.parse("<html>");
  } catch (error) {
    parseError = error;
  }
  assert.equal(userErrorMessage(parseError, "fallback"), "fallback");
  assert.equal(userErrorMessage(new TypeError("Network request failed"), "fallback"), "fallback");
  assert.equal(userErrorMessage("boom", "fallback"), "fallback");
  assert.equal(userErrorMessage(undefined, "fallback"), "fallback");
});
