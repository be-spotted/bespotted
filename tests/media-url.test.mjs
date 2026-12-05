import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import {
  cachedMediaSource,
  canvasMediaUrl,
  externalAvatarUrlForForm,
  keepLapsedPictures,
  mediaRefreshDueAt,
  resolveMediaUrl,
  signedMediaExpiry,
  stableMediaCacheKey,
  withoutLapsedMedia,
} from "../src/lib/mediaUrl.ts";

test("only credential-free HTTPS avatars are sent as external identity", () => {
  assert.equal(
    externalAvatarUrlForForm("https://images.example/avatar.jpg"),
    "https://images.example/avatar.jpg",
  );
  assert.equal(
    externalAvatarUrlForForm("/uploads/avatars/me.jpg?signature=x"),
    null,
  );
  assert.equal(
    externalAvatarUrlForForm("http://images.example/avatar.jpg"),
    null,
  );
  assert.equal(
    externalAvatarUrlForForm("https://user@images.example/avatar.jpg"),
    null,
  );
});

test("signed profile media keeps one stable cache identity", () => {
  const first =
    "https://api.be-spotted.org/uploads/avatar.jpg?expires=1&signature=a";
  const second =
    "https://api.be-spotted.org/uploads/avatar.jpg?expires=2&signature=b";
  assert.equal(stableMediaCacheKey(first), stableMediaCacheKey(second));
  assert.deepEqual(cachedMediaSource(first), {
    uri: first,
    cacheKey: "bespotted-media:api.be-spotted.org/uploads/avatar.jpg",
  });
  assert.equal(cachedMediaSource(null), null);
});

test("media URLs allow HTTPS and same-origin development HTTP only", () => {
  const developmentApi = "http://127.0.0.1:8787";
  assert.equal(
    resolveMediaUrl("/uploads/avatar.jpg?signature=x", developmentApi),
    `${developmentApi}/uploads/avatar.jpg?signature=x`,
  );
  assert.equal(
    resolveMediaUrl("http://127.0.0.1:8787/uploads/avatar.jpg", developmentApi),
    "http://127.0.0.1:8787/uploads/avatar.jpg",
  );
  assert.equal(
    resolveMediaUrl("http://images.example/avatar.jpg", developmentApi),
    null,
  );
  assert.equal(
    resolveMediaUrl("https://images.example/avatar.jpg", developmentApi),
    "https://images.example/avatar.jpg",
  );
});

test("post images use the stable Expo memory and disk cache", () => {
  const source = readFileSync(
    new URL("../src/features/spots/SpotMedia.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /import \{ Image \} from "expo-image"/);
  assert.match(source, /cachePolicy="memory-disk"/);
  assert.match(source, /source=\{cachedMediaSource\(uri\)\}/);
  assert.match(source, /recyclingKey=\{stableMediaCacheKey\(uri\)\}/);
  assert.doesNotMatch(source, /Image,[\s\S]*from "react-native"/);
});

test("signed media expiry is read from the URL query", () => {
  assert.equal(signedMediaExpiry("/uploads/a.jpg?expires=1794484002&signature=x"), 1794484002);
  assert.equal(signedMediaExpiry("https://api.example/uploads/a.jpg?signature=x&expires=12#top"), 12);
  assert.equal(signedMediaExpiry("https://images.example/avatar.jpg"), null);
  assert.equal(signedMediaExpiry("/uploads/a.jpg?expires=soon"), null);
  assert.equal(signedMediaExpiry(null), null);
});

test("a list is refreshed before its earliest renewable picture lapses", () => {
  const signed = (expires) => `/uploads/a.jpg?expires=${expires}&signature=x`;
  const postEnd = (seconds) => new Date(seconds * 1000).toISOString();
  const spots = [
    { authorAvatar: signed(1_600), imageUrl: signed(1_500), expiresAt: postEnd(90_000) },
    // Lapses with its post, so a reload would not renew it.
    { authorAvatar: signed(1_200), expiresAt: postEnd(1_200) },
    { authorAvatar: "https://images.example/avatar.jpg", expiresAt: postEnd(90_000) },
  ];
  assert.equal(mediaRefreshDueAt(spots), 1_500);
  // A URL the last reload did not renew is left to lapse.
  assert.equal(mediaRefreshDueAt(spots, 1_550), 1_600);
  assert.equal(mediaRefreshDueAt([]), null);
});

test("a cached list drops signed URLs that lapsed and keeps the rest", () => {
  const fresh = { id: "a", authorAvatar: "/uploads/avatars/a.jpg?expires=2000&signature=x", mediaUrl: "/uploads/a.jpg?expires=2000&signature=x" };
  const stale = { id: "b", authorAvatar: "https://images.example/b.jpg", imageUrl: "/uploads/b.jpg?expires=900&signature=x", mediaUrl: "/uploads/b.jpg?expires=1000&signature=x" };
  const [first, second] = withoutLapsedMedia([fresh, stale], 1_000);
  assert.equal(first, fresh);
  assert.deepEqual(second, { id: "b", authorAvatar: "https://images.example/b.jpg", imageUrl: null, mediaUrl: null });
});

test("only a client that asks for it keeps lapsed pictures, and a video post keeps only its avatar", () => {
  const signed = (path) => `/uploads/${path}.jpg?expires=900&signature=x`;
  const stale = { id: "a", authorAvatar: signed("avatars/a"), authorAvatarSmallUrl: signed("avatars/a.small"), imageUrl: signed("p"), mediaUrl: signed("p"), pictures: [{}] };
  const dropped = { id: "a", authorAvatar: null, authorAvatarSmallUrl: null, imageUrl: null, mediaUrl: null, pictures: [] };
  assert.deepEqual(withoutLapsedMedia([stale], 1_000), [dropped]);
  keepLapsedPictures();
  try {
    assert.equal(withoutLapsedMedia([stale], 1_000)[0], stale, "a picture post keeps every address");
    const video = { ...stale, mediaKind: "video" };
    assert.deepEqual(withoutLapsedMedia([video], 1_000), [
      { ...dropped, mediaKind: "video", authorAvatar: stale.authorAvatar, authorAvatarSmallUrl: stale.authorAvatarSmallUrl },
    ]);
    const byMime = withoutLapsedMedia([{ ...stale, mediaMime: "Video/MP4" }], 1_000)[0];
    assert.equal(byMime.mediaUrl, null, "a video known by its type drops its address too");
  } finally {
    keepLapsedPictures(false);
  }
  assert.deepEqual(withoutLapsedMedia([stale], 1_000), [dropped]);
});

test("the app asks to keep them at its root and no web file does", () => {
  const root = new URL("../", import.meta.url);
  assert.match(readFileSync(new URL("src/app/AppRoot.tsx", root), "utf8"), /^keepLapsedPictures\(\);$/m);
  const callers = readdirSync(new URL("webapp/src/", root), { recursive: true })
    .filter((file) => /\.tsx?$/.test(file))
    .filter((file) => /\bkeepLapsedPictures\b|@shared\/app\/AppRoot/.test(readFileSync(new URL(`webapp/src/${file}`, root), "utf8")));
  assert.deepEqual(callers, []);
});

test("both clients renew a list's signed pictures through the shared hook", () => {
  const root = new URL("../", import.meta.url);
  const read = (path) => readFileSync(new URL(path, root), "utf8");
  const shared = read("src/features/map/feed/useSignedMediaRefresh.ts");
  assert.doesNotMatch(shared, /\bdocument\.|\bwindow\./);
  assert.match(shared, /if \(sight\.hidden\(\)\) return;/);
  assert.match(read("webapp/src/features/map/controller/useSignedMediaRefresh.ts"), /hidden: \(\) => document\.hidden/);
  assert.match(read("src/features/map/MapScreen.tsx"), /useSignedMediaRefresh\(\{ demo, loadSpots: spotFeed\.loadSpots, spots \}, APP_SIGHT\);/);
  assert.match(read("src/features/map/feed/appSight.ts"), /AppState\.currentState !== "active"/);
});

test("a canvas read of an API picture gets its own cache entry", () => {
  const api = "https://api.example";
  assert.equal(
    canvasMediaUrl(`${api}/uploads/a.jpg?expires=10&signature=ab`, api),
    `${api}/uploads/a.jpg?expires=10&signature=ab&canvas=1`,
  );
  assert.equal(canvasMediaUrl(`${api}/uploads/a.jpg`, api), `${api}/uploads/a.jpg?canvas=1`);
  assert.equal(canvasMediaUrl("https://cdn.example/a.jpg", api), "https://cdn.example/a.jpg");
  assert.equal(canvasMediaUrl("blob:https://app.example/1", api), "blob:https://app.example/1");
  assert.equal(canvasMediaUrl(null, api), null);
});
