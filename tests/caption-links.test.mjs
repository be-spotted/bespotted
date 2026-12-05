import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { splitCaptionLinks } = await import("../src/features/spots/captionLinks.ts");

test("plain text stays one segment", () => {
  assert.deepEqual(splitCaptionLinks("Kto na piwko?"), [{ text: "Kto na piwko?" }]);
});

test("https and www links become links and trailing punctuation stays text", () => {
  assert.deepEqual(splitCaptionLinks("Hala: https://pwr.edu.pl/a-b, www.wroclaw.pl/x."), [
    { text: "Hala: " },
    { text: "https://pwr.edu.pl/a-b", url: "https://pwr.edu.pl/a-b" },
    { text: ", " },
    { text: "www.wroclaw.pl/x", url: "https://www.wroclaw.pl/x" },
    { text: "." },
  ]);
});

test("other schemes are never linked", () => {
  assert.deepEqual(splitCaptionLinks("javascript:alert(1) ftp://a.b"), [
    { text: "javascript:alert(1) ftp://a.b" },
  ]);
});

test("a bracket stays in the link only when the link opens it", () => {
  assert.deepEqual(splitCaptionLinks("https://pl.wikipedia.org/wiki/Odra_(rzeka)."), [
    { text: "https://pl.wikipedia.org/wiki/Odra_(rzeka)", url: "https://pl.wikipedia.org/wiki/Odra_(rzeka)" },
    { text: "." },
  ]);
  assert.deepEqual(splitCaptionLinks("(zobacz https://a.pl/b)"), [
    { text: "(zobacz " },
    { text: "https://a.pl/b", url: "https://a.pl/b" },
    { text: ")" },
  ]);
});

test("Polish closing quotes, an ellipsis and markdown stars stay out of the link", () => {
  assert.deepEqual(splitCaptionLinks("„https://a.pl”"), [
    { text: "„" },
    { text: "https://a.pl", url: "https://a.pl" },
    { text: "”" },
  ]);
  assert.deepEqual(splitCaptionLinks("https://a.pl…"), [
    { text: "https://a.pl", url: "https://a.pl" },
    { text: "…" },
  ]);
  assert.deepEqual(splitCaptionLinks("*https://a.pl/b*"), [
    { text: "*" },
    { text: "https://a.pl/b", url: "https://a.pl/b" },
    { text: "*" },
  ]);
});

test("a link shows its address without the scheme, www and a trailing slash", async () => {
  const { linkLabel } = await import("../src/features/spots/captionLinks.ts");
  assert.equal(linkLabel("https://www.pwr.edu.pl/"), "pwr.edu.pl");
  assert.equal(linkLabel("https://pwr.edu.pl/noc-politechniki?x=1"), "pwr.edu.pl/noc-politechniki?x=1");
  assert.equal(linkLabel("http://WWW.asp.wroc.pl/pl/wydarzenia/"), "asp.wroc.pl/pl/wydarzenia");
});
