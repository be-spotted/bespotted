import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const runBootTheme = (framed) => {
  const html = { style: {}, className: "" };
  const top = { location: { href: "https://app.be-spotted.org/" } };
  const self = { location: { href: "https://app.be-spotted.org/" } };
  const window = framed ? { self, top } : { self, top: self };
  vm.runInNewContext(source("webapp/public/boot-theme.js"), {
    window,
    document: { documentElement: html },
    localStorage: { getItem: () => null },
    matchMedia: () => ({ matches: false }),
  });
  return { html, top };
};

test("the web app hides itself inside another site's frame", () => {
  assert.equal(runBootTheme(true).html.style.display, "none");
  assert.equal(runBootTheme(false).html.style.display, undefined);
});

test("the boot script preloads the map style the app will ask for", () => {
  const config = source("webapp/src/lib/config.ts");
  const preloadsFor = (themeMode, pathname = "/") => {
    const links = [];
    const location = { href: "https://app.be-spotted.org/", pathname };
    const self = { location };
    vm.runInNewContext(source("webapp/public/boot-theme.js"), {
      window: { self, top: self, location },
      document: {
        documentElement: { style: {}, className: "" },
        createElement: () => ({}),
        head: { appendChild: (link) => links.push(link) },
      },
      localStorage: { getItem: () => JSON.stringify({ themeMode }) },
      matchMedia: () => ({ matches: false }),
    });
    return links;
  };
  for (const [themeMode, style] of [["light", "liberty"], ["dark", "dark"], ["oled", "dark"], ["system", "liberty"]]) {
    const [styleLink, tileIndexLink] = preloadsFor(themeMode);
    assert.equal(styleLink.href, `https://tiles.openfreemap.org/styles/${style}`);
    assert.ok(config.includes(`url: "${styleLink.href}"`), styleLink.href);
    assert.equal(tileIndexLink.href, "https://tiles.openfreemap.org/backup_planet");
    assert.deepEqual([styleLink.rel, styleLink.as, styleLink.crossOrigin], ["preload", "fetch", "anonymous"]);
  }
  assert.equal(preloadsFor("dark", "/sso-callback").length, 0);
});

test("browser Back closes the phone search but not the desktop dropdown", () => {
  const depth = source("src/features/map/navigation/panelHistoryDepth.ts");
  assert.match(depth, /!c\.wide && c\.searchExpanded,/);
});

test("a new web post is one step: its pin stays movable while the composer is open", () => {
  assert.match(
    source("webapp/src/features/map/controller/useMapState.ts"),
    /const placing = composer && !editingSpot;/,
  );
  const escape = source("webapp/src/features/map/controller/useEscapeChain.ts");
  assert.doesNotMatch(escape, /backToPlacement/);
  assert.match(escape, /c\.composerLevel === "peek"\) return c\.raiseComposer;/);
  assert.match(source("webapp/src/features/map/MapLayerSection.tsx"), /useDraftPin\(mapInstance, \{\n    placing: ctx.placing,/);
  assert.match(source("webapp/src/features/map/useDraftPin.ts"), /draggable: true/);
  assert.doesNotMatch(source("webapp/src/features/map/MapScreenView.tsx"), /PlacementSection/);
});
