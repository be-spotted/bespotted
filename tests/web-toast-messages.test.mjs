import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { toastKind } = await import("../src/features/map/view/toastMessages.ts");
const { COPY } = await import("../src/i18n/copy.ts");
const { MAP_COPY } = await import("../src/features/map/mapCopy.ts");
const { REPLY_COPY } = await import("../src/features/map/replies/replyCopy.ts");

test("a toast that repeats what the screen shows is dropped, in both languages", () => {
  for (const language of ["pl", "en"]) {
    assert.equal(toastKind(MAP_COPY[language].published), "redundant");
    assert.equal(toastKind(MAP_COPY[language].spotDeleted), "redundant");
    assert.equal(toastKind(MAP_COPY[language].profileSaved), "redundant");
    assert.equal(toastKind(REPLY_COPY[language].deleted), "redundant");
    assert.equal(toastKind(COPY[language].legalAccepted), "redundant");
  }
});

test("failures are error toasts and news stays a plain toast", () => {
  for (const language of ["pl", "en"]) {
    assert.equal(toastKind(COPY[language].reactionSaveFailed), "error");
    assert.equal(toastKind(COPY[language].reportFailed), "error");
    assert.equal(toastKind(COPY[language].linkCopied), "info");
    assert.equal(toastKind(COPY[language].reportAccepted), "info");
  }
  assert.equal(toastKind("Serwer zwrócił własny komunikat."), "info");
});

test("toast and dialog copy has no exclamation marks, emoji or long dashes", () => {
  for (const language of ["pl", "en"]) {
    for (const text of [COPY[language].linkCopied, COPY[language].reportAccepted, COPY[language].reactionSaveFailed]) {
      assert.doesNotMatch(text, /[!–—]|\p{Extended_Pictographic}/u);
    }
  }
});
