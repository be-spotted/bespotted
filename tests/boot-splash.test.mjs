import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { register } from "node:module";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { isMapSpinnerVisible } = await import(
  "../webapp/src/features/map/loadingIndicators.ts"
);

const html = readFileSync(new URL("../webapp/index.html", import.meta.url), "utf8");
const watchdogSource = readFileSync(
  new URL("../webapp/public/boot-watchdog.js", import.meta.url),
  "utf8",
);

function runWatchdog(lang) {
  const attributes = new Map();
  const nodes = { p: { textContent: "" }, button: { textContent: "", onclick: null } };
  const splash = {
    hidden: false,
    querySelector: (selector) => nodes[selector],
    setAttribute: (name, value) => attributes.set(name, value),
  };
  let now = 1_000_000;
  let tick;
  vm.runInNewContext(watchdogSource, {
    document: { getElementById: () => splash, documentElement: { lang } },
    location: { reload() {} },
    setInterval: (callback) => {
      tick = callback;
    },
    Date: { now: () => now },
  });
  const advance = (ms) => {
    now += ms;
    tick();
  };
  return { advance, attributes, nodes, splash };
}

test("boot watchdog stays quiet within 45 seconds, then offers a reload", () => {
  const { advance, attributes } = runWatchdog("pl-PL");
  advance(1000);
  advance(43_000);
  assert.equal(attributes.has("data-stuck"), false);
  advance(2000);
  assert.equal(attributes.has("data-stuck"), true);
});

test("boot watchdog restarts its clock when the splash is hidden and shown again", () => {
  const { advance, attributes, splash } = runWatchdog("pl");
  advance(1000);
  advance(20_000);
  splash.hidden = true;
  advance(15_000);
  splash.hidden = false;
  advance(1000);
  advance(40_000);
  assert.equal(attributes.has("data-stuck"), false);
  advance(5000);
  assert.equal(attributes.has("data-stuck"), true);
});

test("boot watchdog text and the splash label follow the page language", () => {
  const english = runWatchdog("en");
  assert.equal(english.nodes.button.textContent, "Reload");
  assert.equal(english.attributes.get("aria-label"), "Loading");
  const polish = runWatchdog("pl");
  assert.equal(polish.nodes.button.textContent, "Odśwież");
  assert.equal(polish.attributes.get("aria-label"), "Ładowanie");
});

test("the boot script sets the page language before paint, saved choice first", () => {
  const themeSource = readFileSync(
    new URL("../webapp/public/boot-theme.js", import.meta.url),
    "utf8",
  );
  const langFor = (stored, browser) => {
    const html = { style: {}, className: "", lang: "pl" };
    const location = { href: "https://app.be-spotted.org/", pathname: "/sso-callback" };
    const self = { location };
    vm.runInNewContext(themeSource, {
      window: { self, top: self, location },
      document: { documentElement: html },
      localStorage: { getItem: () => JSON.stringify(stored) },
      navigator: { language: browser },
      matchMedia: () => ({ matches: false }),
    });
    return html.lang;
  };
  assert.equal(langFor({ language: "en" }, "pl-PL"), "en");
  assert.equal(langFor({ language: "pl" }, "en-US"), "pl");
  assert.equal(langFor({}, "pl-PL"), "pl");
  assert.equal(langFor({}, "de-DE"), "en");
  const head = html.slice(0, html.indexOf("</head>"));
  assert.ok(head.indexOf('src="/boot-theme.js"') > 0, "runs in <head>, before the splash");
  assert.ok(html.indexOf('src="/boot-watchdog.js"') > html.indexOf('id="boot-splash"'));
});

test("the boot script gives the browser bar the stored theme's canvas before paint", () => {
  const themeSource = readFileSync(
    new URL("../webapp/public/boot-theme.js", import.meta.url),
    "utf8",
  );
  const canvas = { "": "rgb(0, 0, 0)", "splash-dark": "rgb(32, 36, 58)", "splash-light": "rgb(249, 247, 252)" };
  const barFor = (themeMode, systemDark) => {
    const html = { style: {}, className: "", lang: "pl" };
    const meta = { content: "#000000" };
    const location = { href: "https://app.be-spotted.org/", pathname: "/sso-callback" };
    const self = { location };
    vm.runInNewContext(themeSource, {
      window: { self, top: self, location },
      document: { documentElement: html, querySelector: (selector) => (selector === 'meta[name="theme-color"]' ? meta : null) },
      getComputedStyle: (element) => ({ backgroundColor: canvas[element.className] }),
      localStorage: { getItem: () => JSON.stringify({ themeMode }) },
      navigator: { language: "pl-PL" },
      matchMedia: () => ({ matches: systemDark }),
    });
    return meta.content;
  };
  assert.equal(barFor(undefined, false), "rgb(0, 0, 0)");
  assert.equal(barFor("oled", false), "rgb(0, 0, 0)");
  assert.equal(barFor("light", true), "rgb(249, 247, 252)");
  assert.equal(barFor("dark", false), "rgb(32, 36, 58)");
  assert.equal(barFor("system", false), "rgb(249, 247, 252)");
  assert.equal(barFor("system", true), "rgb(32, 36, 58)");
  assert.match(html, /<meta name="theme-color" content="#000000" \/>/);
});

test("the hidden splash cannot block clicks and covers the app when shown", () => {
  assert.match(html, /\.boot-splash\[hidden\] \{ display: none; \}/);
  assert.match(html, /\.boot-splash \{[^}]*background: var\(--background, #000\)/);
});

test("the sign-out splash is driven by auth state, not removed", () => {
  const gate = readFileSync(
    new URL("../webapp/src/features/auth/AuthGate.tsx", import.meta.url),
    "utf8",
  );
  assert.match(gate, /useBootSplash\(shape === "wait"\)/);
  assert.doesNotMatch(gate, /remove\(\)/);
  const hook = readFileSync(
    new URL("../webapp/src/ui/useBootSplash.ts", import.meta.url),
    "utf8",
  );
  assert.match(hook, /useLayoutEffect/);
});

test("the map spinner is hidden when the feed sheet covers it", () => {
  const base = {
    loading: true,
    displayedSpots: [],
    fullScreenOpen: false,
    wide: false,
    feedSheetLevel: "peek",
  };
  assert.equal(isMapSpinnerVisible(base), true);
  assert.equal(isMapSpinnerVisible({ ...base, feedSheetLevel: "hidden" }), true);
  assert.equal(isMapSpinnerVisible({ ...base, feedSheetLevel: "expanded" }), false);
  assert.equal(isMapSpinnerVisible({ ...base, feedSheetLevel: "full" }), false);
  // Wide, the panel shows skeleton rows: one loader at a time.
  assert.equal(isMapSpinnerVisible({ ...base, feedSheetLevel: "full", wide: true }), false);
  assert.equal(isMapSpinnerVisible({ ...base, displayedSpots: [{}] }), false);
  assert.equal(isMapSpinnerVisible({ ...base, fullScreenOpen: true }), false);
  assert.equal(isMapSpinnerVisible({ ...base, loading: false }), false);
});

test("the boot script starts the tile index the map style last named", () => {
  const themeSource = readFileSync(new URL("../webapp/public/boot-theme.js", import.meta.url), "utf8");
  const preloadsFor = (storedIndex) => {
    const links = [];
    const location = { href: "https://app.be-spotted.org/", pathname: "/" };
    const self = { location };
    vm.runInNewContext(themeSource, {
      window: { self, top: self, location },
      document: {
        documentElement: { style: {}, className: "", lang: "pl" },
        querySelector: () => null,
        createElement: () => ({}),
        head: { appendChild: (link) => links.push(link.href) },
      },
      getComputedStyle: () => ({}),
      localStorage: { getItem: (key) => (key === "bespotted.mapTileIndex.v1" ? storedIndex : "{}") },
      navigator: { language: "pl-PL" },
      matchMedia: () => ({ matches: true }),
    });
    return links;
  };
  assert.deepEqual(preloadsFor(null), ["https://tiles.openfreemap.org/styles/dark", "https://tiles.openfreemap.org/backup_planet"]);
  assert.equal(preloadsFor("https://tiles.openfreemap.org/planet")[1], "https://tiles.openfreemap.org/planet");
  assert.equal(preloadsFor("https://example.com/planet")[1], "https://tiles.openfreemap.org/backup_planet", "only OpenFreeMap");
});
