import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a skeleton waits before it shows, on the web and in the app, also with reduced motion", () => {
  const css = read("webapp/src/styles/posts.css");
  assert.match(
    css,
    /\.post-skeleton-list,\s*\.row-skeleton-list \{ animation: skeleton-appear var\(--bs-duration-base\) ease-in 250ms backwards; \}/,
  );
  assert.match(css, /@keyframes skeleton-appear \{\s*from \{ opacity: 0; \}\s*\}/);
  assert.match(css, /\.post-skeleton-list,\s*\.row-skeleton-list \{ animation-duration: 1ms; \}/);
  assert.match(read("webapp/src/ui/PostSkeleton.tsx"), /className="post-skeleton-list"/);
  assert.match(read("webapp/src/ui/RowSkeleton.tsx"), /className=\{`row-skeleton-list /);

  const native = read("src/ui/lists/Skeleton.tsx");
  assert.match(native, /const APPEAR_DELAY_MS = 250;/);
  assert.match(native, /withDelay\(\s*late \? 0 : APPEAR_DELAY_MS,[\s\S]*?ReduceMotion\.Never,\s*\)/);
  assert.match(native, /setTimeout\(\(\) => setDue\(true\), APPEAR_DELAY_MS\)/, "a late skeleton waits the same before its rows exist");
});

test("an empty inbox that polls or refreshes keeps its empty state", () => {
  const inbox = read("src/features/map/notifications/useNotificationInbox.ts");
  assert.match(inbox, /notificationsOpen && remote\.data === undefined && remote\.isFetching/);
});
