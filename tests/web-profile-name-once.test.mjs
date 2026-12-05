import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("the profile name shows once: the header takes it over after it scrolls away", () => {
  const sheet = read("../webapp/src/features/profile/ProfileSheet.tsx");
  assert.match(sheet, /<h3 className="profile-name" ref=\{nameRef\}>/);
  assert.match(sheet, /const headerName = profile\.partial \|\| nameAway;/);
  const css = read("../webapp/src/styles/profile.css");
  assert.match(css, /\.profile-sheet:not\(\.header-name\) \.sheet-header-title \{ opacity: 0; \}/);
});

test("panel scrollers are thin with a track in the panel colour", () => {
  const base = read("../webapp/src/styles/base.css");
  assert.match(base, /html \{ scrollbar-color: var\(--bs-border-strong\) transparent; \}/);
  assert.match(base, /\.feed-content,\n\.sheet-scroll,\n\.search-suggestion-scroll \{ scrollbar-width: thin; \}/);
});
