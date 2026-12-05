import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { pushTargetFromData } = await import("../src/features/notifications/pushTarget.ts");
const { appIconBadgeCount } = await import("../src/features/notifications/appIconBadge.ts");
const { spotIdFromDeepLinkParts } = await import("../src/lib/deepLinks.ts");

test("a tapped push opens the post, the notices or the operator inbox, as the backend sends them", () => {
  assert.deepEqual(pushTargetFromData({ spotId: "spot-1", path: "/spots/spot-1", notificationId: "n1" }), {
    kind: "spot",
    spotId: "spot-1",
  });
  assert.deepEqual(pushTargetFromData({ path: "/notifications", notificationId: "n2" }), { kind: "notifications" });
  assert.deepEqual(pushTargetFromData({ path: "/admin/reports" }), { kind: "operator", tab: "reports" });
  assert.deepEqual(pushTargetFromData({ path: "/admin/automated" }), { kind: "operator", tab: "automated" });
});

test("a push with nothing to open opens nothing", () => {
  for (const data of [null, undefined, "x", {}, { path: "/somewhere" }, { spotId: "../x" }, { path: "/spots/" }]) {
    assert.equal(pushTargetFromData(data), null, JSON.stringify(data));
  }
});

test("the icon badge adds unread notifications and messages, and clears for a guest", () => {
  assert.equal(appIconBadgeCount({ signedIn: true, unreadNotifications: 3, unreadMessages: 2 }), 5);
  assert.equal(appIconBadgeCount({ signedIn: true, unreadNotifications: 0, unreadMessages: 0 }), 0);
  assert.equal(appIconBadgeCount({ signedIn: false, unreadNotifications: 3, unreadMessages: 2 }), 0);
  assert.equal(appIconBadgeCount({ signedIn: true, unreadNotifications: -1, unreadMessages: 1 }), 1);
});

test("App Links and the app scheme open a post only for the web's /spots/<id> route", () => {
  const parts = (url) => {
    const parsed = new URL(url);
    return spotIdFromDeepLinkParts(parsed.hostname, parsed.pathname);
  };
  assert.equal(parts("https://app.be-spotted.org/spots/abc"), "abc");
  assert.equal(parts("https://app.be-spotted.org/spots/abc/"), "abc");
  assert.equal(parts("https://app.be-spotted.org/spots/abc?utm_source=x"), "abc");
  assert.equal(spotIdFromDeepLinkParts("spots", "abc"), "abc");
  assert.equal(parts("https://app.be-spotted.org/spots/abc/replies"), null);
  assert.equal(parts("https://app.be-spotted.org/spots"), null);
  assert.equal(parts("https://app.be-spotted.org/"), null);
  assert.equal(parts("https://app.be-spotted.org/sign-in"), null);
  assert.equal(spotIdFromDeepLinkParts("spots", "abc/extra"), null);
});
