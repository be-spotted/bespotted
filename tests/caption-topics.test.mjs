import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { captionTopics, captionWithTopics, prepareSpotTopics, splitCaptionTopics } = await import(
  "../src/features/spots/topics.ts"
);

const sent = (caption) => prepareSpotTopics(captionTopics(caption).join(","));

test("topics come from #tags in the caption, lower case and once each", () => {
  assert.deepEqual(captionTopics("Kawa na #PWR i #pwr, potem #Nauka"), ["pwr", "nauka"]);
  assert.deepEqual(captionTopics("bez tagów"), []);
  assert.equal(sent("#Kawa #kawa #KAWA").normalized, "kawa");
});

test("tags next to punctuation keep only the word", () => {
  assert.deepEqual(captionTopics("(#kawa), #herbata! #sok? #woda. \"#mleko\""), [
    "kawa",
    "herbata",
    "sok",
    "woda",
    "mleko",
  ]);
  assert.deepEqual(captionTopics("#kawa\n#nauka"), ["kawa", "nauka"]);
});

test("Polish letters, digits, underscores and inner hyphens stay in the tag", () => {
  assert.deepEqual(captionTopics("#Wrocław #żółć_2026 #uczelnia-pwr #a-"), [
    "wrocław",
    "żółć_2026",
    "uczelnia-pwr",
    "a",
  ]);
});

test("a hash inside a word, a link or a mention is not a tag", () => {
  assert.deepEqual(captionTopics("abc#def https://a.pl/#top a.pl/x#y @ola#kawa"), []);
  assert.deepEqual(captionTopics("# samotny ##podwójny"), ["podwójny"]);
});

test("more than five topics is the existing too_many error", () => {
  const five = sent("#a #b #c #d #e");
  assert.equal(five.error, null);
  assert.equal(five.normalized, "a,b,c,d,e");
  assert.equal(sent("#a #b #c #d #e #f").error, "too_many");
  assert.equal(sent("#a #b #c #d #e #a #b").error, null);
});

test("the caption splits into text and topic segments in place", () => {
  assert.deepEqual(splitCaptionTopics("Kawa (#PWR)!"), [
    { text: "Kawa (" },
    { text: "#PWR", topic: "pwr" },
    { text: ")!" },
  ]);
  assert.deepEqual(splitCaptionTopics(""), [{ text: "" }]);
  assert.deepEqual(splitCaptionTopics("#a"), [{ text: "#a", topic: "a" }]);
});

test("editing carries topics that the caption does not mention", () => {
  assert.equal(captionWithTopics("Kawa na #pwr", "pwr,nauka"), "Kawa na #pwr #nauka");
  assert.equal(captionWithTopics("Kawa  \n", "kawa i ciastko,uczelnia-pwr"), "Kawa #kawa_i_ciastko #uczelnia-pwr");
  assert.equal(captionWithTopics("Bez zmian #a", ""), "Bez zmian #a");
  assert.equal(captionWithTopics("Bez zmian #a", "A"), "Bez zmian #a");
  assert.equal(captionWithTopics("", "kawa"), "#kawa ");
  const carried = captionWithTopics("Opis", "kawa i ciastko,nauka,pwr");
  assert.equal(sent(carried).normalized, "kawa_i_ciastko,nauka,pwr");
});

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("both composers send the caption's tags and move carried topics into it", () => {
  const shared = source("src/features/spots/useCaptionTopics.ts");
  assert.match(shared, /return captionTopics\(caption\)\.join\(","\);/);
  assert.match(shared, /caption: captionWithTopics\(draft\.caption \?\? "", draft\.topics\),\s+topics: ""/);
  assert.match(shared, /setCaption\(\(current\) => captionWithTopics\(current, topics\)\)/);
  const controller = source("webapp/src/features/map/controller/useComposerController.ts");
  assert.match(controller, /const topics = useCaptionTopics\(c\);/);
  assert.match(controller, /c\.loadSpotDraft\(withTopicsInCaption\(draft\)\)/);
  const app = source("src/features/map/slots/ComposerSlotState.ts");
  assert.match(app, /const topics = useCaptionTopics\(input\);/);
  assert.match(app, /const loadDraft = input\.loadSpotDraft;/);
  assert.match(app, /loadDraft\(withTopicsInCaption\(draft\)\)/);
  assert.doesNotMatch(app, /=> input\.loadSpotDraft\(/);
  assert.match(source("src/features/map/MapScreen.tsx"), /useComposerSlot\(withExtras<ComposerSlotInput>\(ctx, /);
  for (const path of ["webapp/src/features/spots/ComposerSheet.tsx", "src/features/map/view/ComposerSheet.tsx"]) {
    const sheet = source(path);
    assert.doesNotMatch(sheet, /composer-topics|composerTopicsLabel|topicLimitHint/);
    assert.match(sheet, /tooManyTopics \? t\.tooManyTopics : null/);
  }
});

test("Escape closes an open composer option before the composer", () => {
  const chain = source("webapp/src/features/map/controller/useEscapeChain.ts");
  const option = chain.indexOf("if (c.composerOption) return () => c.setComposerOption(null);");
  assert.ok(option > chain.indexOf("return c.raiseComposer;"));
  assert.ok(option < chain.indexOf("c.requestDiscardComposer();"));
});
