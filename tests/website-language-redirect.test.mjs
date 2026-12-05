import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const themeScript = readFileSync(new URL("../website/public/theme.js", import.meta.url), "utf8");

const redirectFor = ({ userAgent, language, savedLanguage = null }) => {
  let target = null;
  const root = { lang: "pl", dataset: {} };
  vm.runInNewContext(themeScript, {
    URL,
    location: {
      href: "https://be-spotted.org/",
      pathname: "/",
      search: "",
      hash: "",
      replace: (url) => {
        target = url.toString();
      },
    },
    navigator: { userAgent, languages: [language] },
    localStorage: {
      getItem: (key) => (key === "bespotted-language" ? savedLanguage : null),
    },
    document: {
      documentElement: root,
      body: null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
    },
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    HTMLImageElement: class {},
    HTMLLinkElement: class {},
    HTMLButtonElement: class {},
  });
  return target;
};

const browser = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36";

test("an English browser on the Polish homepage moves to /en/", () => {
  assert.equal(redirectFor({ userAgent: browser, language: "en-US" }), "https://be-spotted.org/en/");
  assert.equal(redirectFor({ userAgent: browser, language: "pl-PL" }), null);
});

test("crawlers read the Polish homepage as served, so it keeps its own canonical", () => {
  for (const userAgent of [
    "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  ]) {
    assert.equal(redirectFor({ userAgent, language: "en-US" }), null, userAgent);
  }
});

test("an explicit English choice still wins", () => {
  assert.equal(
    redirectFor({ userAgent: browser, language: "pl-PL", savedLanguage: "en" }),
    "https://be-spotted.org/en/",
  );
});
