import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const {
  followButtonLabel,
  peopleAfterFollow,
  peopleListNote,
  profileAfterFollow,
  removesFromFollowingList,
  splitFollowBack,
  validateProfileDraft,
} = await import("../src/features/map/profile/profileLogic.ts");

const draft = { displayName: " Ala ", handle: "ala_1", status: " hi ", bio: " bio " };
const mine = { id: "me", mine: true, handle: "ala_1", followersCount: 2, followingCount: 2, isFollowing: false };

test("a profile needs a name", () => {
  assert.deepEqual(validateProfileDraft({ ...draft, displayName: "  " }, mine), { error: "name" });
});

test("an unchanged tag is not sent and not revalidated", () => {
  const result = validateProfileDraft(draft, mine);
  assert.equal(result.error, null);
  assert.deepEqual(result.update, { displayName: "Ala", status: "hi", bio: "bio" });
});

test("a changed tag must be valid and is sent", () => {
  assert.deepEqual(validateProfileDraft({ ...draft, handle: "1x" }, mine), { error: "handle" });
  const result = validateProfileDraft({ ...draft, handle: "nowa_ala" }, mine);
  assert.equal(result.update.handle, "nowa_ala");
  assert.equal(result.currentHandle, "ala_1");
});

test("following changes the right profile counter and never goes negative", () => {
  const other = { ...mine, id: "u", mine: false, followersCount: 0 };
  assert.equal(profileAfterFollow(other, "u", true).followersCount, 1);
  assert.equal(profileAfterFollow(other, "u", true).isFollowing, true);
  assert.equal(profileAfterFollow(other, "u", false).followersCount, 0);
  assert.equal(profileAfterFollow(mine, "u", true).followingCount, 3);
  assert.equal(profileAfterFollow(other, "x", true), other);
  assert.equal(profileAfterFollow(null, "x", true), null);
});

test("unfollowing removes a person only from your own following list", () => {
  const people = [{ id: "u", followersCount: 1, isFollowing: true }, { id: "v", followersCount: 1 }];
  assert.deepEqual(peopleAfterFollow(people, "u", false, true).map((p) => p.id), ["v"]);
  assert.equal(peopleAfterFollow(people, "u", false, false)[0].isFollowing, false);
  assert.equal(peopleAfterFollow(people, "u", true, true).length, 2);
  assert.equal(removesFromFollowingList("following", mine), true);
  assert.equal(removesFromFollowingList("friends", mine), false);
  assert.equal(removesFromFollowingList("following", { ...mine, mine: false }), false);
});

test("a mutual follow reads as friends, a one-way follow back offers to follow back", () => {
  const copy = { friends: "Znajomi", unfollow: "Obserwujesz", followBack: "Obserwuj też", follow: "Obserwuj" };
  assert.equal(followButtonLabel(copy, { isFollowing: true, followsYou: true }), "Znajomi");
  assert.equal(followButtonLabel(copy, { isFollowing: true, followsYou: false }), "Obserwujesz");
  assert.equal(followButtonLabel(copy, { isFollowing: false, followsYou: true }), "Obserwuj też");
  assert.equal(followButtonLabel(copy, { isFollowing: false }), "Obserwuj");
});

test("your own Friends tab lists people to follow back first, other lists stay whole", () => {
  const friend = { id: "f", isFollowing: true, followsYou: true };
  const fan = { id: "n", isFollowing: false, followsYou: true };
  assert.deepEqual(splitFollowBack([fan, friend], true), { followBack: [fan], rest: [friend] });
  assert.deepEqual(splitFollowBack([fan, friend], false), { followBack: [], rest: [fan, friend] });
  const followedBack = peopleAfterFollow([fan, friend], "n", true, false);
  assert.deepEqual(splitFollowBack(followedBack, true).followBack, []);
});

test("a private friends list shows a note instead of an empty list", () => {
  assert.equal(peopleListNote({ mine: false, friendsListVisible: "none" }), "private");
  assert.equal(peopleListNote({ mine: false, friendsListVisible: "mutual" }), "mutual");
  assert.equal(peopleListNote({ mine: false, friendsListVisible: "all" }), null);
  assert.equal(peopleListNote({ mine: true, friendsListPublic: false }), "ownPrivate");
  assert.equal(peopleListNote({ mine: true, friendsListPublic: true }), null);
  // Profiles cached before the setting existed carry neither field.
  assert.equal(peopleListNote({ mine: false }), null);
  assert.equal(peopleListNote({ mine: true }), null);
});
