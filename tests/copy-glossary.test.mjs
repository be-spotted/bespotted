import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

// docs/UI_GUIDELINES.md "Glossary": one word per thing in each language.
// The copy files are src/i18n and every *Copy*.ts file; operator-only copy
// (moderation tools) speaks to the team and is left out.
const root = path.resolve(new URL("..", import.meta.url).pathname);
const OPERATOR_COPY = new Set([
  "src/features/moderation/supportCopy.ts",
  "src/features/moderation/accountRestrictionCopy.ts",
]);

const COMMON = [
  { word: "spot", pattern: /\bspots?\b/i, use: "post / wpis, or place / miejsce" },
  { word: "hub", pattern: /\bhubs?\b/i, use: "place / miejsce" },
];
const ENGLISH = [
  { word: "reaction", pattern: /\breactions?\b/i, use: "thanks" },
  { word: "comment", pattern: /\bcomments?\b/i, use: "reply" },
  { word: "another spelling of a failure", pattern: /\b(couldn't|unable to)\b/i, use: "Could not" },
];
const POLISH = [
  { word: "reakcja", pattern: /\breakcj/i, use: "podziękowanie" },
  { word: "komentarz", pattern: /\bkomentarz/i, use: "odpowiedź" },
  { word: "feed", pattern: /\bfeed(?!back)\w*/i, use: "wpisy / lista wpisów" },
];

const walk = (dir) =>
  readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : walk(rel);
    return /Copy\w*\.ts$/.test(entry.name) || (dir === "src/i18n" && entry.name.endsWith(".ts")) ? [rel] : [];
  });

const strings = (text) =>
  [...text.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "").matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map(
    ([, plain, template]) => (plain ?? template).replace(/\$\{[^}]*\}/g, " "),
  ).filter((value) => !isCode(value));

// Import paths, keys and key unions ("spot" | "reply") are code, not copy.
const isCode = (value) => !/\s/.test(value) && (/[/@]/.test(value) || /^[a-z_]+([A-Z]\w*)?$/.test(value));

export function glossaryProblems(file, text) {
  // Copy objects list pl first, then en: what comes after "en: {" is English.
  const split = text.search(/\n\s*en:\s*\{/);
  const parts = split < 0 ? [[text, [...ENGLISH, ...POLISH]]] : [[text.slice(0, split), POLISH], [text.slice(split), ENGLISH]];
  return parts.flatMap(([part, rules]) =>
    strings(part).flatMap((value) =>
      [...COMMON, ...rules]
        .filter(({ pattern }) => pattern.test(value))
        .map(({ word, use }) => `${file}: "${value}" uses ${word}, write ${use}`),
    ),
  );
}

test("copy keeps to the glossary: post, thanks, reply, profile, place", () => {
  const files = [...new Set([...walk("src"), ...walk("webapp/src")])].filter((file) => !OPERATOR_COPY.has(file));
  assert.ok(files.length > 30);
  const problems = files.flatMap((file) => glossaryProblems(file, readFileSync(path.join(root, file), "utf8")));
  assert.deepEqual(problems, []);
});

test("the glossary guard catches each banned word", () => {
  const text = `pl: { a: "Usuń komentarz", b: "Feed", c: "Nie udało się zapisać reakcji." },
  en: { a: "New spot", b: "Couldn't load", c: "Could not save the reaction.", d: \`\${spots} Hub\` }`;
  assert.equal(glossaryProblems("x.ts", text).length, 7);
  const allowed = `import x from "../spots/eventTime";
  pl: { a: "Bespotted", b: "formularz feedbacku", k: "feedAreaTitle" },
  en: { a: "Feed", b: "This can't be undone.", c: "spot" }`;
  assert.deepEqual(glossaryProblems("x.ts", allowed), []);
});
