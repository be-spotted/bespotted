import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

// docs/UI_GUIDELINES.md "Web tokens": the app mirrors the web tokens by role.
// Every --bs-* token in tokens.css has a native twin with the same value in
// src/ui/tokens/webTokens.ts, or is listed there as web only with a reason.
const css = readFileSync(new URL("../webapp/src/styles/tokens.css", import.meta.url), "utf8");
const native = await import(new URL("../src/ui/tokens/webTokens.ts", import.meta.url).href);

const camel = (name) => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
const squash = (value) => value.replace(/\s+/g, "").toLowerCase();

const blocks = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^}]*)\}/g)].map(([, selector, body]) => ({
  selector: selector.trim().replace(/\s+/g, " "),
  tokens: Object.fromEntries(
    [...body.matchAll(/(--bs-[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
  ),
}));
const block = (selector) => {
  const found = blocks.find((entry) => entry.selector === selector);
  assert.ok(found, `tokens.css has a ${selector} block`);
  return found.tokens;
};

const THEMES = {
  oled: ':root, html[data-theme="oled"]',
  dark: 'html[data-theme="dark"]',
  light: 'html[data-theme="light"]',
};
const scale = block(":root");

const px = (value) => {
  const match = /^(-?\d+(?:\.\d+)?)px$/.exec(value);
  assert.ok(match, `${value} is a px length`);
  return Number(match[1]);
};
const ms = (value) => {
  const match = /^(\d+)ms$/.exec(value);
  assert.ok(match, `${value} is a ms duration`);
  return Number(match[1]);
};
const font = (value) => {
  const match = /^(\d{3}) (\d+)px\/(\d+)px var\(--bs-font\)$/.exec(value);
  assert.ok(match, `${value} is a font shorthand`);
  return { fontWeight: match[1], fontSize: Number(match[2]), lineHeight: Number(match[3]) };
};
const shadow = (value) => {
  const match = /^(-?\d+)(?:px)? (-?\d+)px (\d+)px (rgba\([^)]+\))$/.exec(value);
  assert.ok(match, `${value} is a shadow`);
  return { offsetX: Number(match[1]), offsetY: Number(match[2]), blur: Number(match[3]), color: squash(match[4]) };
};

// Each scale token's twin and the value the web token must turn into.
const scaleTwin = (name, value) => {
  const rest = name.slice("--bs-".length);
  if (rest in native.webOnlyTokens || name in native.webOnlyTokens) return null;
  let match;
  if ((match = /^space-(\d)$/.exec(rest))) return [native.space[match[1]], px(value)];
  if ((match = /^radius-(\w+)$/.exec(rest))) return [native.radius[match[1]], px(value)];
  if ((match = /^duration-(\w+)$/.exec(rest))) return [native.duration[match[1]], ms(value)];
  if ((match = /^text-(\w+)$/.exec(rest))) return [native.type[match[1]], font(value)];
  if (rest === "ease") {
    const points = /^cubic-bezier\(([^)]+)\)$/.exec(value)[1].split(",").map(Number);
    return [native.ease ? [...native.ease] : undefined, points];
  }
  if (rest === "focus-ring") {
    assert.match(value, /^\d+px solid var\(--bs-focus\)$/, "the ring is drawn in the theme's focus colour");
    return [native.focusRing, { width: px(value.split(" ")[0]) }];
  }
  if (rest === "map-note-shadow") {
    const twin = native.mapNoteShadow;
    return [twin && { ...twin, color: squash(twin.color) }, shadow(value)];
  }
  if (/^(on-)?map-/.test(rest)) {
    const twin = native.mapColors[camel(rest)];
    return [twin && squash(twin), squash(value)];
  }
  if (["rail-width", "panel-width", "target-min"].includes(rest)) return [native.layout[camel(rest)], px(value)];
  return [undefined, value];
};

test("every scale token has a native twin with the same value", () => {
  for (const [name, value] of Object.entries(scale)) {
    const pair = scaleTwin(name, value);
    if (pair === null) continue;
    const [twin, expected] = pair;
    assert.notEqual(twin, undefined, `${name} has no native twin in src/ui/tokens/webTokens.ts`);
    assert.deepEqual(twin, expected, `${name} differs: web ${value}`);
  }
});

test("every colour role has a native twin with the same value in each theme", () => {
  for (const [theme, selector] of Object.entries(THEMES)) {
    const web = block(selector);
    const roles = native.colors[theme];
    assert.ok(roles, `src/ui/tokens/webTokens.ts has the ${theme} theme`);
    for (const [name, value] of Object.entries(web)) {
      const role = camel(name.slice("--bs-".length));
      assert.ok(role in roles, `${theme}: ${name} has no native twin (colors.${theme}.${role})`);
      assert.equal(squash(roles[role]), squash(value), `${theme}: ${name} differs`);
    }
    for (const role of Object.keys(roles)) {
      const name = `--bs-${role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
      assert.ok(name in web, `${theme}: colors.${theme}.${role} has no web token ${name}`);
    }
  }
});

test("no native scale twin lacks its web token", () => {
  const groups = {
    space: (key) => `--bs-space-${key}`,
    radius: (key) => `--bs-radius-${key}`,
    duration: (key) => `--bs-duration-${key}`,
    type: (key) => `--bs-text-${key}`,
    layout: (key) => `--bs-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
    mapColors: (key) => `--bs-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
  };
  for (const [group, nameOf] of Object.entries(groups)) {
    for (const key of Object.keys(native[group])) {
      assert.ok(nameOf(key) in scale, `${group}.${key} has no web token ${nameOf(key)}`);
    }
  }
  for (const name of Object.keys(native.webOnlyTokens)) {
    assert.ok(name in scale, `${name} is listed as web only but tokens.css has no such token`);
  }
});
