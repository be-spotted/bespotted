import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);
register("./support/memory-async-storage-loader.mjs", import.meta.url);

const storage = (await import("@react-native-async-storage/async-storage")).default;
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Clerk's last answer is kept with who it was, for the next start", async () => {
  await storage.setItem("bespotted.auth.lastState.v1", "signed-out");
  const { lastAuthNow, parseLastAuth, readLastAuth, rememberAuthState } = await import("../src/features/auth/lastAuthState.ts");
  assert.equal(lastAuthNow(), undefined, "nothing is known before the read");
  assert.deepEqual(await readLastAuth(), { signedOut: true, member: null });
  const member = { id: "user_1", fullName: "Ada L", firstName: "Ada", hasImage: true, imageUrl: "https://img/a" };
  rememberAuthState(member);
  assert.deepEqual(lastAuthNow(), { signedOut: false, member }, "a sign-in in this run stops the guest hint at once");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(parseLastAuth(await storage.getItem("bespotted.auth.lastState.v1")), { signedOut: false, member });
  rememberAuthState(null);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(await storage.getItem("bespotted.auth.lastState.v1"), "signed-out");
  assert.deepEqual(parseLastAuth("signed-in"), { signedOut: false, member: null }, "an older value waits for Clerk");
  assert.deepEqual(parseLastAuth("{bad"), { signedOut: false, member: null });
  assert.deepEqual(parseLastAuth(JSON.stringify({ member: { fullName: "x" } })), { signedOut: false, member: null }, "no id, no member map");
});

test("a member seen signed in gets their map before Clerk answers, and keeps it", async () => {
  const { authShape } = await import("../src/features/auth/authShape.ts");
  const before = { isLoaded: false, isSignedIn: undefined, timedOut: false, hintSignedOut: false };
  assert.equal(authShape({ ...before, hintMember: true }), "member");
  assert.equal(authShape({ ...before, hintMember: true, timedOut: true }), "member", "its requests wait for Clerk");
  assert.equal(authShape({ ...before, isLoaded: true, isSignedIn: false, hintMember: true }), "guest", "Clerk's answer decides");
  assert.equal(authShape(before), "wait", "the web passes no member hint");
  const gate = read("src/features/auth/AuthGate.tsx");
  assert.match(gate, /memberSnapshot=\{loaded \? null : snapshot\}/);
  assert.match(gate, /auth=\{loaded \? auth : \{ \.\.\.auth, getToken: tokenWithin\(auth\.getToken\) \}\}/, "an early request fails in time instead of waiting forever");
  assert.match(gate, /clerk=\{loaded \? clerk : undefined\}/, "log out waits for Clerk");
  assert.match(gate, /key=\{auth\.userId \?\? snapshot\?\.id\}/, "another person gets a map of their own");
  assert.match(read("src/features/map/settings/DeleteAccountRow.tsx"), /disabled=\{!ctx\.clerk\}/);
  assert.match(read("src/features/map/view/ShellTopBar.tsx"), /signOut: !!ctx\.clerk/);
  assert.equal(gate.match(/<AuthenticatedMapScreen/g)?.length, 1, "one member map for the hint and Clerk's answer, never mounted again");
  const account = read("src/features/map/screen/useMapScreenAccount.ts");
  assert.match(account, /const user = clerkUser \?\? memberSnapshot \?\? null;/);
  assert.match(account, /const currentUserId = demo \? "demo-user" : \(user\?\.id \?\? ""\);/);
});

test("the app and the web decide what to paint before Clerk answers with one rule", () => {
  const gate = read("src/features/auth/AuthGate.tsx");
  assert.match(gate, /const shape = authShape\(\{ isLoaded, isSignedIn, timedOut: authLoadTimedOut, hintSignedOut: hint\.signedOut, hintMember: !!hint\.member \}\);/);
  assert.match(gate, /if \(shape === "wait"\) return <BrandedLoadingScreen \/>;/);
  assert.match(gate, /if \(shape === "member"\) return <AuthenticatedMapScreen snapshot=\{hint\.member\} \/>;/);
  assert.match(gate, /if \(isLoaded\) rememberAuthState\(shown \? \(JSON\.parse\(shown\) as MemberSnapshot\) : null, !!isSignedIn\);/);
  assert.match(gate, /\{authAsk \? <SignInPrompt/, "an action opens the prompt at once, as on the web");
  assert.match(read("src/features/auth/SignInPrompt.tsx"), /busy=\{busy \|\| !isLoaded\}/, "its button waits for Clerk");
  assert.match(read("webapp/src/features/auth/authShape.ts"), /export \{ authShape, type AuthShape \} from "@shared\/features\/auth\/authShape";/);
  // One guest map for the hint, the timeout and Clerk's answer, so it is never mounted again.
  assert.equal(gate.match(/<MapScreen guest/g)?.length, 1);
});
