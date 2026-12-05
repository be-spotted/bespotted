import type { ProfileTab, UserProfile, UserSummary } from "../../../app/types";
import type { PeopleListNote } from "../../profile/friendsPrivacyCopy";
import {
  isEditableProfileHandle,
  normalizeProfileHandleInput,
  sanitizeProfileHandleInput,
} from "../../../lib/text";

export type ProfileDraftResult =
  | { error: "name" | "handle" }
  | {
      error: null;
      handle: string;
      currentHandle: string;
      update: { displayName: string; handle?: string; status: string; bio: string };
    };

export function validateProfileDraft(
  draft: { displayName: string; handle: string; status: string; bio: string },
  viewingProfile: UserProfile | null,
): ProfileDraftResult {
  const displayName = draft.displayName.trim();
  const handle = sanitizeProfileHandleInput(draft.handle);
  const currentHandle = viewingProfile?.mine
    ? normalizeProfileHandleInput(viewingProfile.handle ?? "")
    : "";
  const handleChanged = handle !== currentHandle;
  if (!displayName) return { error: "name" };
  if (handleChanged && !isEditableProfileHandle(handle)) return { error: "handle" };
  return {
    error: null,
    handle,
    currentHandle,
    update: {
      displayName,
      ...(handleChanged ? { handle } : {}),
      status: draft.status.trim(),
      bio: draft.bio.trim(),
    },
  };
}

export function profileAfterFollow(
  profile: UserProfile | null,
  userId: string,
  following: boolean,
): UserProfile | null {
  if (!profile) return profile;
  const delta = following ? 1 : -1;
  if (profile.id === userId) {
    return {
      ...profile,
      isFollowing: following,
      followersCount: Math.max(0, profile.followersCount + delta),
    };
  }
  if (profile.mine) {
    return { ...profile, followingCount: Math.max(0, profile.followingCount + delta) };
  }
  return profile;
}

export function peopleAfterFollow(
  people: UserSummary[],
  userId: string,
  following: boolean,
  removeFromList: boolean,
): UserSummary[] {
  const delta = following ? 1 : -1;
  const updated = people.map((person) =>
    person.id === userId
      ? {
          ...person,
          isFollowing: following,
          followersCount: Math.max(0, person.followersCount + delta),
        }
      : person,
  );
  return removeFromList && !following ? updated.filter((person) => person.id !== userId) : updated;
}

export type FollowState = "friends" | "following" | "followsYou" | "none";

export function followStateOf(person: Pick<UserProfile, "isFollowing" | "followsYou">): FollowState {
  if (person.isFollowing) return person.followsYou ? "friends" : "following";
  return person.followsYou ? "followsYou" : "none";
}

export function followButtonLabel(
  copy: { friends: string; unfollow: string; followBack: string; follow: string },
  person: Pick<UserProfile, "isFollowing" | "followsYou">,
) {
  const labels: Record<FollowState, string> = {
    friends: copy.friends,
    following: copy.unfollow,
    followsYou: copy.followBack,
    none: copy.follow,
  };
  return labels[followStateOf(person)];
}

/** On your own Friends tab, people you do not follow back yet are listed first. */
export function splitFollowBack(people: UserSummary[], ownFriendsTab: boolean) {
  if (!ownFriendsTab) return { followBack: [], rest: people };
  const followBack = people.filter((person) => followStateOf(person) === "followsYou");
  return { followBack, rest: people.filter((person) => !followBack.includes(person)) };
}

export const removesFromFollowingList = (tab: ProfileTab, viewingProfile: UserProfile | null) =>
  tab === "following" && !!viewingProfile?.mine;

/** The line shown on a profile's Friends and Following tabs, if any. */
export function peopleListNote(
  profile: Pick<UserProfile, "mine" | "friendsListVisible" | "friendsListPublic">,
): PeopleListNote | null {
  if (profile.mine) return profile.friendsListPublic === false ? "ownPrivate" : null;
  if (profile.friendsListVisible === "none") return "private";
  if (profile.friendsListVisible === "mutual") return "mutual";
  return null;
}
