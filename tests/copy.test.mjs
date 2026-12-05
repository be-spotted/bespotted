import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { COPY } = await import("../src/i18n/copy.ts");

test("web login, the web feed and the crash screen read their text from the copy", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const polish = /[ąćęłńóśźż]|Zaloguj|Wróć|Spróbuj/i;
  assert.doesNotMatch(read("webapp/src/features/auth/SignInPrompt.tsx"), polish);
  assert.doesNotMatch(read("src/app/AnalyticsErrorBoundary.tsx"), polish);
  assert.doesNotMatch(read("webapp/src/features/map/controller/useFeedController.ts"), /"Nie udało/);
  for (const language of ["pl", "en"]) {
    assert.ok(COPY[language].appErrorTitle);
    assert.ok(COPY[language].appErrorBody);
    assert.ok(COPY[language].appErrorRetry);
  }
});

test("Polish and English copy expose the same non-empty keys", () => {
  const polishKeys = Object.keys(COPY.pl).sort();
  const englishKeys = Object.keys(COPY.en).sort();

  assert.deepEqual(polishKeys, englishKeys);
  for (const key of polishKeys) {
    assert.equal(typeof COPY.pl[key], "string");
    assert.equal(typeof COPY.en[key], "string");
    assert.notEqual(COPY.pl[key].trim(), "");
    assert.notEqual(COPY.en[key].trim(), "");
  }
});

test("analytics consent copy explains optional collection and withdrawal", () => {
  for (const language of ["pl", "en"]) {
    const copy = COPY[language];
    assert.notEqual(copy.analyticsOff, copy.analyticsOn);
    assert.match(
      copy.analyticsDescription,
      language === "pl" ? /domyślnie wyłączona/i : /off by default/i,
    );
    assert.match(
      copy.analyticsDescription,
      language === "pl" ? /wycofać zgodę/i : /withdraw consent/i,
    );
    assert.doesNotMatch(
      copy.analyticsDescription,
      /wysyła też treść|also sends the message/i,
    );
    assert.match(
      copy.analyticsDescription,
      language === "pl" ? /nie wysyła treści feedbacku/i : /does not send feedback/i,
    );
  }
});

test("shared authentication and location copy is platform-neutral", () => {
  for (const language of ["pl", "en"]) {
    assert.doesNotMatch(COPY[language].signInRequired, /Google/i);
    assert.doesNotMatch(COPY[language].onboardingFootnote, /Android/i);
  }
});

test("reply pagination copy is available in Polish and English", () => {
  for (const language of ["pl", "en"]) {
    assert.notEqual(COPY[language].loadMore.trim(), "");
    assert.notEqual(COPY[language].repliesLoading.trim(), "");
    assert.notEqual(COPY[language].repliesLoadMoreFailed.trim(), "");
  }
});

// Interface text lives in copy modules. Elsewhere a Polish string may only sit
// in the Polish half of a bilingual table (`pl:`) or ternary, so an English
// interface never shows it.
test("components hold no Polish text outside the Polish half of a bilingual choice", async () => {
  const { default: ts } = await import("typescript");
  const { execFileSync } = await import("node:child_process");
  const root = new URL("../", import.meta.url);
  const files = execFileSync(
    "git",
    ["ls-files", "src/**/*.ts", "src/**/*.tsx", "webapp/src/**/*.ts", "webapp/src/**/*.tsx"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean)
    .filter((file) => !/\.test\.|\/i18n\//.test(file) && !/copy[^/]*$/i.test(file));
  // Operator audit notes and the demo data are Polish on purpose; the Photon
  // result type is never shown.
  const allowed = new Set([
    "src/features/moderation/quickDecision.ts",
    "src/features/spots/demoData.ts",
    "src/features/search/photonSuggestion.ts",
  ]);
  const polish = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]|\b(Zaloguj|Zamknij|Wstecz|Anuluj|Zapisz|Szukaj|Wyloguj|Ladowanie)\b/;
  // Which branch of a language condition is Polish: true, false, or none.
  const polishBranch = (condition) => {
    const text = condition.getText();
    const negated = /!==?\s*["'](pl|en)["']|!is(Pl|En)\b/.test(text);
    if (/["']pl["']|\bisPl\b/.test(text)) return !negated;
    if (/["']en["']|\bisEn\b/.test(text)) return negated;
    return null;
  };
  const inPolishHalf = (node) => {
    for (let child = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
      if (ts.isPropertyAssignment(parent) && /^["']?pl["']?$/.test(parent.name.getText())) return true;
      if (ts.isConditionalExpression(parent) && child !== parent.condition) {
        const branch = polishBranch(parent.condition);
        if (branch !== null && child === (branch ? parent.whenTrue : parent.whenFalse)) return true;
      }
      if (ts.isIfStatement(parent) && child === parent.thenStatement) {
        if (polishBranch(parent.expression) === true) return true;
      }
    }
    return false;
  };
  const found = [];
  for (const file of files.filter((name) => !allowed.has(name))) {
    const text = readFileSync(new URL(file, root), "utf8");
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const visit = (node) => {
      const value =
        ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)
          ? node.text
          : ts.isJsxText(node)
            ? node.text
            : null;
      if (value && polish.test(value) && !inPolishHalf(node)) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart());
        found.push(`${file}:${line + 1} ${JSON.stringify(value.trim().slice(0, 60))}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.deepEqual(found, []);
});

// The copy modules the web and the phone app share: each language table holds
// the same keys, with text or a text function behind every one.
test("shared copy modules give Polish and English the same non-empty keys", async () => {
  const { execFileSync } = await import("node:child_process");
  const root = new URL("../", import.meta.url);
  const modules = execFileSync("git", ["ls-files", "src/i18n/*Copy.ts"], { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  assert.ok(modules.length >= 18);
  const shape = (value, path) => {
    if (typeof value === "string") {
      assert.notEqual(value.trim(), "", path);
      return "string";
    }
    if (typeof value === "function") return "function";
    assert.equal(typeof value, "object", path);
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, shape(value[key], `${path}.${key}`)]),
    );
  };
  let tables = 0;
  for (const file of modules) {
    const module = await import(new URL(file, root).href);
    for (const [name, value] of Object.entries(module)) {
      if (!value || typeof value !== "object" || !("pl" in value) || !("en" in value)) continue;
      tables += 1;
      assert.deepEqual(Object.keys(value).sort(), ["en", "pl"], `${file} ${name}`);
      assert.deepEqual(shape(value.pl, `${file} ${name}.pl`), shape(value.en, `${file} ${name}.en`), `${file} ${name}`);
    }
  }
  assert.ok(tables >= 18);
});

test("the web keeps no copy module of its own", async () => {
  const { execFileSync } = await import("node:child_process");
  const files = execFileSync("git", ["ls-files", "webapp/src/**/*Copy.ts", "webapp/src/**/*copy.ts"], {
    cwd: new URL("../", import.meta.url),
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);
  assert.deepEqual(files, []);
});

// Bilingual text lives in src/i18n, so the phone app can show the same words:
// a web file holds no Polish, not even in the Polish half of a table.
test("the web holds no Polish text of its own", async () => {
  const { default: ts } = await import("typescript");
  const { execFileSync } = await import("node:child_process");
  const root = new URL("../", import.meta.url);
  const files = execFileSync("git", ["ls-files", "webapp/src/**/*.ts", "webapp/src/**/*.tsx"], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);
  const polish = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]|\b(Zaloguj|Zamknij|Wstecz|Anuluj|Zapisz|Szukaj|Wyloguj|Ladowanie)\b/;
  const found = [];
  for (const file of files) {
    const text = readFileSync(new URL(file, root), "utf8");
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const visit = (node) => {
      const value =
        ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node) ? node.text : null;
      if (value && polish.test(value)) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart());
        found.push(`${file}:${line + 1} ${JSON.stringify(value.trim().slice(0, 60))}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.deepEqual(found, []);
});
