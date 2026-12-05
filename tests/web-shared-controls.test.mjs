import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

// The web app has one version of each shared control (docs/UI_GUIDELINES.md,
// "Shared post controls (web)" and "Shared primitives (web)"). A second
// heart, share glyph, action button, tab strip or retired class outside its
// component is the drift these rules catch.
const webSrc = path.resolve(new URL("../webapp/src", import.meta.url).pathname);

const RULES = [
  {
    name: "the heart glyph",
    pattern: /\bmdiHeart(Outline)?\b/,
    owners: ["features/spots/actions/LikeButton.tsx", "features/spots/doubleTapLike.ts"],
  },
  {
    name: "the share glyph",
    pattern: /\bmdiShareVariant\w*/,
    owners: ["features/share/ShareMenu.tsx"],
  },
  {
    name: "the post action class",
    pattern: /["'`]post-action(?![-\w])/,
    // LikeButton draws the author's own thanks count in the same shape, but
    // as a label, not a control.
    owners: ["features/spots/actions/PostActionButton.tsx", "features/spots/actions/LikeButton.tsx"],
  },
  {
    name: "the incognito author mark",
    pattern: /\bmdiIncognito\b/,
    owners: [
      "features/spots/AuthorAvatar.tsx",
      "features/map/spotPinImages.ts",
      "features/settings/NotificationsSheet.tsx",
      "features/spots/ComposerSheet.tsx",
    ],
  },
  {
    name: "a tab strip",
    pattern: /role="tab"/,
    owners: ["ui/Tabs.tsx"],
  },
  {
    // One popup menu (ui/Menu.tsx); the emoji row of a message is not a list of actions.
    name: "a popup menu",
    pattern: /role="menu"/,
    owners: ["ui/Menu.tsx", "features/messages/ReactionMenu.tsx"],
  },
  {
    // docs/UI_GUIDELINES.md "Chips, tabs and badges": over the map the feeds
    // are pills, inside a panel or sheet they are underline Tabs.
    name: "a feed pill outside the map",
    pattern: /["'` ]map-pill(?![-\w])/,
    owners: ["features/map/CategoryChips.tsx"],
  },
  {
    name: "the reply thread line",
    pattern: /["'`]thread-line\b/,
    owners: ["ui/ThreadLine.tsx"],
  },
  {
    // docs/UI_GUIDELINES.md "Guests": one quiet way in (the rail, the phone
    // account menu) and the one prompt. Nothing else asks a guest
    // to sign in; someone's profile is public, not an account-only panel.
    name: "a sign-in call to action",
    pattern: /google-g-logo\.png|\bt\.signIn\b|\bloginWithGoogle\b|\bstartSignIn\b|\bonStartSignIn\b/,
    owners: [
      "features/auth/SignInPrompt.tsx",
      "features/auth/AuthGate.tsx",
      "features/map/controller/useCoreController.ts",
      "features/map/controller/useMapState.ts",
      "features/shell/NavRail.tsx",
      // The phone's account menu: the guest's way in, where the avatar sits.
      "features/shell/AccountMenu.tsx",
    ],
  },
  {
    name: "a control hidden from guests",
    pattern: /readOnlyGuest[^;{}]{0,40}\?\s*\(?\s*<(Like|Save|Reply|Follow)Button\b/,
    owners: [],
  },
  {
    // docs/UI_GUIDELINES.md "Dialogs and toasts". Panels (Sheet) and the photo
    // viewer are not popups.
    name: "a dialog",
    pattern: /role=["{]*["'`](dialog|alertdialog)["'`]|aria-modal=/,
    owners: [
      "ui/Dialog.tsx",
      // Passes its role to Dialog.
      "ui/AlertHost.tsx",
      "ui/Sheet.tsx",
      "ui/PhotoViewer.tsx",
      "features/shell/useKeyboardShortcuts.ts",
    ],
  },
  {
    // One count badge everywhere: the rail, the phone avatar, menus.
    name: "a count badge",
    pattern: /["'`]count-badge\b|["'` ](top-action-pill|profile-account-badge)(?![-\w])/,
    owners: ["ui/CountBadge.tsx"],
  },
  {
    name: "a toast",
    pattern: /className=\{?["'`][^"'`]*\btoast(-host|-text|-action)?(?![-\w])/,
    owners: ["ui/Toast.tsx"],
  },
  {
    name: "a retired one-off class",
    pattern:
      /["'` ](sheet-empty|sheet-center|saved-empty|feed-tabs?|profile-tabs?|profile-person|profile-pill|detail-author-row|chat-person|meetup-tag|detail-meetup-pill|feed-card-meetup|settings-error|caption-error|edit-error|login-error|anonymous-avatar-fallback|feed-avatar-button|guest-intro|reply-composer-guest|login-screen|auth-modal-layer|snackbar(-host|-text)?|feed-switcher-option|alert-(dialog|backdrop|actions|title|message)|consent-(backdrop|dialog|actions|links|header|icon|footnote)|bottom-sheet(-backdrop)?|legal-(body|row|accept)|crop-(backdrop|actions|title))(?![-\w])/,
    owners: [],
  },
];

const styleFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.name.endsWith(".css") ? [path.join(dir, entry.name)] : [],
  );

// Post actions come in two sizes only, and only posts.css draws them.
const CSS_RULES = [
  { name: "the post action look", pattern: /\.post-action(?![s\w-])|\.post-action-icon/, owners: ["posts.css"] },
  { name: "the retired --error colour", pattern: /var\(--(on-)?error/, owners: [] },
  { name: "the dialog look", pattern: /\.dialog(?![\w-])|\.dialog-backdrop/, owners: ["dialogs.css", "crop.css"] },
  { name: "the toast look", pattern: /\.toast(?![\w-])|\.toast-host/, owners: ["layout.css"] },
  // One thread line: drawn by ThreadLine.tsx and placed only in thread.css.
  { name: "the thread line", pattern: /\.thread-line|background:\s*var\(--bs-border-strong\)/, owners: ["thread.css"] },
  // docs/UI_GUIDELINES.md "Actions": one filled primary, drawn by Button.
  // The map's "+" and the open-in-browser page are the same purple, not a
  // second button style.
  {
    name: "the primary button fill",
    pattern: /background(-color)?:\s*var\(--bs-action-primary\)/,
    owners: ["controls.css", "layout.css", "auth.css"],
  },
  {
    name: "a font family without the token",
    pattern: /font-family:\s*(?!\s|inherit|var\(--)/,
    // tokens.css declares the Bespotted Emoji face itself.
    owners: ["tokens.css"],
  },
];

export function strayStyles(files) {
  return CSS_RULES.flatMap((rule) =>
    files
      .filter(({ file, text }) => rule.pattern.test(text) && !rule.owners.includes(file))
      .map(({ file }) => `${rule.name} in ${file}`),
  );
}

// An underline on hover means "this text opens its own page". Only real
// links get it; a surface that is one button (the reply preview, a row)
// takes the hover surface instead.
const HOVER_UNDERLINE_LINKS = ["button.post-author", ".topic-pill", ".mention-link", ".post-link", ".reply-author"];

export function strayHoverUnderlines(files) {
  return files.flatMap(({ file, text }) =>
    [...text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /text-decoration:\s*underline/.test(body))
      .flatMap(([, selectors]) => selectors.split(",").map((part) => part.trim()))
      .filter((selector) => selector.includes(":hover"))
      .filter((selector) => !HOVER_UNDERLINE_LINKS.some((link) => selector.startsWith(`${link}:hover`)))
      .map((selector) => `${selector} in ${file}`),
  );
}

// A touch screen keeps :hover on the last tapped element, so a hover style
// outside `@media (hover: hover)` sticks after a tap (a tinted heart, a
// "selected" row). Every :hover rule sits inside that query.
export function unguardedHovers(files) {
  return files.flatMap(({ file, text }) => {
    const css = text.replace(/\/\*[\s\S]*?\*\//g, "");
    const found = [];
    const guards = [];
    let start = 0;
    for (let i = 0; i < css.length; i++) {
      if (css[i] === "{") {
        const prelude = css.slice(start, i).trim();
        const guarded = guards.at(-1) || /^@media[^{]*\(\s*hover\s*:\s*hover\s*\)/.test(prelude);
        if (!prelude.startsWith("@") && prelude.includes(":hover") && !guarded) found.push(`${prelude} in ${file}`);
        guards.push(guarded);
        start = i + 1;
      } else if (css[i] === "}") {
        guards.pop();
        start = i + 1;
      } else if (css[i] === ";" && !guards.length) start = i + 1;
    }
    return found;
  });
}

const sourceFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });

export function strayUses(files) {
  return RULES.flatMap((rule) =>
    files
      .filter(({ file, text }) => rule.pattern.test(text) && !rule.owners.includes(file))
      .map(({ file }) => `${rule.name} in ${file}`),
  );
}

test("post actions and the author mark have one implementation in the web app", () => {
  const files = sourceFiles(webSrc).map((full) => ({
    file: path.relative(webSrc, full).split(path.sep).join("/"),
    text: readFileSync(full, "utf8"),
  }));
  assert.deepEqual(strayUses(files), []);
});

test("shared styles have one owner, two action sizes and no retired colour", () => {
  const files = styleFiles(path.join(webSrc, "styles")).map((full) => ({
    file: path.basename(full),
    text: readFileSync(full, "utf8"),
  }));
  assert.deepEqual(strayStyles(files), []);
  const button = readFileSync(path.join(webSrc, "features/spots/actions/PostActionButton.tsx"), "utf8");
  assert.match(button, /export type PostActionSize = "regular" \| "compact";/);
  assert.match(button, /ICON_SIZE: Record<PostActionSize, number> = \{ regular: 22, compact: 18 \}/);
  const sizes = files.find(({ file }) => file === "posts.css").text.match(/\.size-[\w-]+/g) ?? [];
  assert.deepEqual([...new Set(sizes)], [".size-compact"]);
});

// Shared controls keep hover inside @media (hover: hover), so a tap on a
// touch screen never leaves a tinted control behind.
const HOVER_SAFE_STYLES = ["controls.css", "lists.css", "composer.css", "base.css"];

export function bareHovers(text) {
  let rest = text.replace(/\/\*[\s\S]*?\*\//g, "");
  for (let at = rest.indexOf("@media (hover: hover)"); at >= 0; at = rest.indexOf("@media (hover: hover)")) {
    let depth = 0;
    let end = rest.indexOf("{", at);
    for (; end < rest.length; end += 1) {
      if (rest[end] === "{") depth += 1;
      if (rest[end] === "}" && --depth === 0) break;
    }
    rest = rest.slice(0, at) + rest.slice(end + 1);
  }
  return [...rest.matchAll(/([^{}]*:hover[^{}]*)\{/g)].map(([, selector]) => selector.trim());
}

test("shared controls hover only where a pointer can hover", () => {
  for (const file of HOVER_SAFE_STYLES) {
    const text = readFileSync(path.join(webSrc, "styles", file), "utf8");
    assert.deepEqual(bareHovers(text), [], file);
  }
  assert.deepEqual(bareHovers("@media (hover: hover) { .a:hover { x: y; } } .b:hover { x: y; }"), [".b:hover"]);
});

// The phone sheet's feed line: the sheet drags from it, so no element in it
// may be a scroll container or let the browser take a touch (that turned a
// small vertical move into a fling that opened the whole sheet).
test("the phone feed tabs stay compact and leave every touch to the sheet", () => {
  const css = readFileSync(path.join(webSrc, "styles/feedSwitcher.css"), "utf8");
  assert.match(css, /\.tabs\.fit\.feed-switcher \{[^}]*overflow: visible;[^}]*touch-action: none;/);
  assert.match(css, /\.feed-switcher-caption \{[^}]*height: 56px;[^}]*padding: var\(--bs-space-3\) 0 0 var\(--bs-space-2\);[^}]*touch-action: none;/);
  const switcher = readFileSync(path.join(webSrc, "features/map/FeedSwitcher.tsx"), "utf8");
  assert.match(switcher, /<Tabs\s+fit\s+compact\s+className="feed-switcher"/);
  const lists = readFileSync(path.join(webSrc, "styles/lists.css"), "utf8");
  assert.match(lists, /\.tabs\.compact \.tab-label \{ font: var\(--bs-text-label\); \}/);
});

test("one primary button: the purple fill with a white label", () => {
  const controls = readFileSync(path.join(webSrc, "styles/controls.css"), "utf8");
  assert.match(controls, /\.md-button-contained \{ background: var\(--bs-action-primary\); color: var\(--bs-on-action-primary\); \}/);
  assert.doesNotMatch(controls, /var\(--primary\)/);
  assert.deepEqual(
    strayStyles([{ file: "messages.css", text: ".accept { background: var(--bs-action-primary); }" }]),
    ["the primary button fill in messages.css"],
  );
});

test("only links underline on hover, and the reply preview steps up instead", () => {
  const files = styleFiles(path.join(webSrc, "styles")).map((full) => ({
    file: path.basename(full),
    text: readFileSync(full, "utf8"),
  }));
  assert.deepEqual(strayHoverUnderlines(files), []);
  assert.deepEqual(
    strayHoverUnderlines([
      { file: "postComments.css", text: ".post-comment:hover .post-comment-author { text-decoration: underline; }" },
      { file: "posts.css", text: ".mention-link:hover, .x:hover { text-decoration: underline; } .text-link { text-decoration: underline; }" },
    ]),
    [".post-comment:hover .post-comment-author in postComments.css", ".x:hover in posts.css"],
  );
  const preview = files.find(({ file }) => file === "postComments.css").text;
  assert.doesNotMatch(preview, /--bs-surface-raised/);
  assert.match(preview, /\.post-comment:focus-visible \{ outline: 2px solid var\(--bs-focus\)/);
});

test("every hover style needs a pointer that hovers", () => {
  const files = styleFiles(path.join(webSrc, "styles")).map((full) => ({
    file: path.basename(full),
    text: readFileSync(full, "utf8"),
  }));
  assert.deepEqual(unguardedHovers(files), []);
  assert.deepEqual(
    unguardedHovers([
      {
        file: "x.css",
        text: [
          ".a:hover { color: red; }",
          "@media (hover: hover) { .b:hover { color: red; } }",
          "@media (max-width: 899px) { .c:hover, .c.on { color: red; } }",
          "@media (max-width: 899px) { @media (hover: hover) { .d:hover { color: red; } } }",
          "/* .e:hover { } */ .f { color: red; }",
        ].join("\n"),
      },
    ]),
    [".a:hover in x.css", ".c:hover, .c.on in x.css"],
  );
});

test("a link in a post is one quiet line and the event tag has no fill", () => {
  const posts = readFileSync(path.join(webSrc, "styles/posts.css"), "utf8");
  const block = (selector) => posts.match(new RegExp(`\\n${selector.replace(".", "\\.")} \\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(block(".post-link"), /white-space: nowrap;/);
  assert.match(block(".post-link"), /text-overflow: ellipsis;/);
  assert.match(block(".post-link"), /text-decoration: none;/);
  assert.doesNotMatch(block(".event-tag"), /background/);
  const linked = readFileSync(path.join(webSrc, "features/spots/LinkedText.tsx"), "utf8");
  assert.match(linked, /title=\{segment\.url\}/);
  assert.match(linked, /\{linkLabel\(segment\.text\)\}/);
});

test("the style guard catches a third size, a stray colour or font", () => {
  assert.deepEqual(
    strayStyles([
      { file: "spotDetail.css", text: ".reply .post-action-icon { width: 24px; }" },
      { file: "feed.css", text: ".x { color: var(--error); }" },
      { file: "shell.css", text: ".x { font-family: Inter, sans-serif; }" },
      { file: "spotDetail.css", text: ".reply::before { width: 2px; background: var(--bs-border-strong); }" },
      { file: "feed.css", text: ".post-actions.compact { gap: 12px; } .x { font-family: var(--bs-font); }" },
    ]),
    [
      "the post action look in spotDetail.css",
      "the retired --error colour in feed.css",
      "the thread line in spotDetail.css",
      "a font family without the token in shell.css",
    ],
  );
});

test("a missing picture is the person's initial, never the brand mark; a failed photo keeps its box", () => {
  const avatar = readFileSync(path.join(webSrc, "ui/Avatar.tsx"), "utf8");
  assert.doesNotMatch(avatar, /BrandMark/);
  assert.match(avatar, /profile-avatar-initial/);
  const media = readFileSync(path.join(webSrc, "features/spots/SpotMedia.tsx"), "utf8");
  assert.match(media, /onError=\{\(\) => setFailedUri\(uri\)\}/);
  assert.match(media, /media-failed/);
});

test("the guard catches a second heart or action button", () => {
  assert.deepEqual(
    strayUses([
      { file: "features/spots/ReplyRow.tsx", text: 'import { mdiHeart } from "@mdi/js";' },
      { file: "features/x/Row.tsx", text: '<button className="post-action like">' },
      { file: "features/x/Card.tsx", text: "className={`post-action${on}`}" },
    ]),
    [
      "the heart glyph in features/spots/ReplyRow.tsx",
      "the post action class in features/x/Row.tsx",
      "the post action class in features/x/Card.tsx",
    ],
  );
  assert.deepEqual(
    strayUses([
      { file: "features/x/Row.tsx", text: '<div className="post-actions">' },
      { file: "features/x/Row.tsx", text: '<span className="post-action-icon">' },
    ]),
    [],
  );
});

test("the guest guard catches a sign-in nudge or a hidden control", () => {
  assert.deepEqual(
    strayUses([
      { file: "features/map/FeedEmpty.tsx", text: "action={{ label: t.signIn, onClick: ctx.startSignIn }}" },
      { file: "features/spots/X.tsx", text: '<img src="/google-g-logo.png" alt="" />' },
      { file: "features/map/FeedSpotItem.tsx", text: "{!ctx.readOnlyGuest ? (\n  <SaveButton saved />" },
      { file: "features/map/FeedSection.tsx", text: '<div className="guest-intro">' },
    ]),
    [
      "a sign-in call to action in features/map/FeedEmpty.tsx",
      "a sign-in call to action in features/spots/X.tsx",
      "a control hidden from guests in features/map/FeedSpotItem.tsx",
      "a retired one-off class in features/map/FeedSection.tsx",
    ],
  );
});

test("every way in shows the sign-in prompt before Google", () => {
  // The prompt carries "For people aged 16 and over" with the Terms and
  // Privacy links, which the law asks for before the Google page.
  const owners = sourceFiles(webSrc)
    .filter((full) => /authenticateWithRedirect/.test(readFileSync(full, "utf8")))
    .map((full) => path.relative(webSrc, full).split(path.sep).join("/"));
  assert.deepEqual(owners, ["features/auth/SignInPrompt.tsx"]);
});

test("only a task closes with an X; every view goes back", () => {
  // Sheet headers live in components; "close" is also a history step name in lib/.
  const closers = sourceFiles(webSrc)
    .filter((full) => full.endsWith(".tsx"))
    .filter((full) => /kind:\s*[^,}]*"close"/.test(readFileSync(full, "utf8")))
    .map((full) => path.relative(webSrc, full).split(path.sep).join("/"))
    .filter((file) => file !== "ui/Sheet.tsx")
    .sort();
  assert.deepEqual(closers, ["features/profile/EditProfileSheet.tsx", "features/spots/ComposerSheet.tsx"]);
});

test("small controls reach the 44px target through one hit-area rule", () => {
  const layout = readFileSync(path.join(webSrc, "styles/targets.css"), "utf8");
  for (const selector of [".md-button::after", "button.author-avatar::after", ".topic-pill::after", ".maplibregl-ctrl-compass::after", ".maplibregl-ctrl-attrib-button::after"]) {
    assert.ok(layout.includes(selector), selector);
  }
  assert.match(layout, /min\(0px, calc\(\(100% - var\(--bs-target-min\)\) \/ 2\)\)/);
});

test("a guest has no way to add a post", () => {
  const read = (file) => readFileSync(path.join(webSrc, file), "utf8");
  assert.match(read("features/map/MapStatusSection.tsx"), /const showAdd = !covered && !ctx\.readOnlyGuest/);
  assert.match(read("features/shell/useKeyboardShortcuts.ts"), /event\.key === "n" && !event\.repeat && !ctxRef\.current\.readOnlyGuest/);
  assert.match(read("features/map/FeedEmpty.tsx"), /ctx\.readOnlyGuest\s*\?\s*undefined/);
  assert.doesNotMatch(read("features/map/FeedSection.tsx"), /startPlacing/);
});

test("the dialog and toast guard catches a second popup or a retired class", () => {
  assert.deepEqual(
    strayUses([
      { file: "features/x/Confirm.tsx", text: '<div className="x" role="dialog" aria-modal="true">' },
      { file: "features/x/Note.tsx", text: '<div className="toast">' },
      { file: "features/x/Old.tsx", text: '<div className="snackbar">' },
      { file: "features/x/Ask.tsx", text: '<div className="alert-dialog">' },
    ]),
    [
      "a dialog in features/x/Confirm.tsx",
      "a toast in features/x/Note.tsx",
      "a retired one-off class in features/x/Old.tsx",
      "a retired one-off class in features/x/Ask.tsx",
    ],
  );
  assert.deepEqual(
    strayStyles([
      { file: "feed.css", text: ".dialog { padding: 0; }" },
      { file: "feed.css", text: ".toast-host { top: 0; }" },
    ]),
    ["the dialog look in feed.css", "the toast look in feed.css"],
  );
});

test("the time in an author line never shrinks; the name takes the ellipsis", () => {
  const css = (file) => readFileSync(path.join(webSrc, "styles", file), "utf8");
  assert.match(css("posts.css"), /\.post-meta-rest \{\s*flex: none;/);
  // Any share of the shrink puts an ellipsis on the name: the handle takes it all first.
  assert.match(css("posts.css"), /\.post-meta-handle \{\s*flex: 0 1000000 auto;/);
  // The phone card has no handle: its time and distance wrap away before the name is cut.
  assert.match(css("feedCarousel.css"), /\.feed-card-part \{ flex: none;/);
  assert.match(css("feedCarousel.css"), /\.feed-card-meta \{[^}]*flex-wrap: wrap;[^}]*overflow: hidden;/);
  assert.match(css("spotDetail.css"), /\.reply-meta-rest \{ flex: none;/);
  assert.match(css("feedCarousel.css"), /\.feed-card-author \{[^}]*text-overflow: ellipsis;/);
});

test("the composer's submit looks disabled until the post has text", () => {
  const sheet = readFileSync(path.join(webSrc, "features", "spots", "ComposerSheet.tsx"), "utf8");
  assert.match(sheet, /className="composer-submit"[\s\S]*?disabled=\{[^}]*!ctx\.caption\.trim\(\)/);
});

// Publishing refuses an event without a photo or video, so the button never
// looks ready while that is the case, and says why beside it.
test("the composer's submit stays disabled while an event has no photo or video", () => {
  const sheet = readFileSync(path.join(webSrc, "features", "spots", "ComposerSheet.tsx"), "utf8");
  assert.match(sheet, /const needsMedia = ctx\.isMeetup && !hasMedia;/);
  assert.match(sheet, /className="composer-submit"[\s\S]*?disabled=\{[^}]*needsMedia\}/);
  assert.match(sheet, /needsMedia \? \([\s\S]*?composer-submit-reason[\s\S]*?needsMedia\}/);
});

