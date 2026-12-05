import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { findMentionTokens, insertMention, mentionQueryAt, splitMentions } = await import(
  "../src/features/spots/mentions.ts"
);
const { splitCaptionLinks } = await import("../src/features/spots/captionLinks.ts");

const handles = (text) => findMentionTokens(text).map((token) => token.handle);

test("mention tokens follow the profile handle grammar", () => {
  assert.deepEqual(
    handles("Hej @Ala_1 i @bob, (@cezary) @ab @1abc ala@example.com"),
    ["ala_1", "bob", "cezary"],
  );
  assert.deepEqual(handles("@abcdefghijklmnopqrstu"), []);
  assert.deepEqual(handles("@abcdefghijklmnopqrst"), ["abcdefghijklmnopqrst"]);
  assert.deepEqual(handles("@alaś @ala@bob @@ala"), []);
  assert.deepEqual(handles("koniec @ala."), ["ala"]);
});

test("only stored mentions become profile links", () => {
  assert.deepEqual(splitMentions("Kawa z @Ala i @nieznany", [{ handle: "ala", userId: "u1" }]), [
    { text: "Kawa z " },
    { text: "@Ala", mentionUserId: "u1" },
    { text: " i @nieznany" },
  ]);
  assert.deepEqual(splitMentions("Kawa z @ala", undefined), [{ text: "Kawa z @ala" }]);
});

test("caption links and mentions split together, and a link keeps its @", () => {
  assert.deepEqual(
    splitCaptionLinks("@ala zobacz https://x.com/@ala.", [{ handle: "ala", userId: "u1" }]),
    [
      { text: "@ala", mentionUserId: "u1" },
      { text: " zobacz " },
      { text: "https://x.com/@ala", url: "https://x.com/@ala" },
      { text: "." },
    ],
  );
  assert.deepEqual(splitCaptionLinks("@ala hej"), [{ text: "@ala hej" }]);
});

test("the @ token at the caret opens suggestions from one character", () => {
  assert.deepEqual(mentionQueryAt("Hej @a", 6), { start: 4, query: "a" });
  assert.deepEqual(mentionQueryAt("@al", 3), { start: 0, query: "al" });
  assert.deepEqual(mentionQueryAt("Hej @al ma", 7), { start: 4, query: "al" });
  assert.equal(mentionQueryAt("Hej @", 5), null);
  assert.equal(mentionQueryAt("Hej @ala ", 9), null);
  assert.equal(mentionQueryAt("ala@ex", 6), null);
  assert.equal(mentionQueryAt("@1ab", 4), null);
  assert.equal(mentionQueryAt("Hej @ala", 6), null, "the caret is inside a longer word");
});

test("picking a suggestion replaces the token and leaves one space", () => {
  assert.deepEqual(insertMention("Hej @al", { start: 4, query: "al" }, 7, "ala_k"), {
    text: "Hej @ala_k ",
    caret: 11,
  });
  const inMiddle = insertMention("@al jutro", { start: 0, query: "al" }, 3, "ala");
  assert.deepEqual(inMiddle, { text: "@ala jutro", caret: 5 });
  assert.equal(mentionQueryAt(inMiddle.text, inMiddle.caret), null, "the list must not reopen");
  assert.deepEqual(insertMention("@al\njutro", { start: 0, query: "al" }, 3, "ala"), {
    text: "@ala \njutro",
    caret: 5,
  });
});
