import type { UserSummary } from "@shared/app/types";
import { peopleListNote, splitFollowBack } from "@shared/features/map/profile/profileLogic";
import { FRIENDS_PRIVACY_COPY } from "@shared/features/profile/friendsPrivacyCopy";

import { EmptyState } from "../../ui/EmptyState";
import { mediaUrlFor } from "../../lib/media";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { FollowButton } from "./FollowButton";
import { PersonRow } from "./PersonRow";
import { copyOrOriginal } from "@shared/lib/imageSizes";

// People rows of the Friends and Following tabs. Your own Friends tab lists
// people you do not follow back yet first, so you can follow back.
export function ProfilePeople({ ctx }: { ctx: MapCtx }) {
  const note = peopleListNote(ctx.displayedProfile);
  const noteText = note ? FRIENDS_PRIVACY_COPY[ctx.language].notes[note] : "";
  if (note === "private") return <EmptyState title={noteText} />;
  return (
    <>
      {noteText ? <p className="profile-people-note">{noteText}</p> : null}
      <ProfilePeopleRows ctx={ctx} />
    </>
  );
}

function ProfilePeopleRows({ ctx }: { ctx: MapCtx }) {
  const { t, profilePeople } = ctx;
  const ownFriendsTab = ctx.displayedProfile.mine && ctx.profileTab === "friends";
  const { followBack, rest } = splitFollowBack(profilePeople, ownFriendsTab);
  const row = (person: UserSummary) => (
    <PersonRow
      key={person.id}
      person={{ ...person, avatarUri: mediaUrlFor(copyOrOriginal(person.avatarUrl, person.avatarSmallUrl)) }}
      openLabel={t.openProfile}
      onOpen={() => void ctx.openProfile(person.id)}
      action={
        !person.mine ? (
          <FollowButton quiet person={person} copy={t} onToggle={() => void ctx.followProfile(person.id, person.isFollowing)} />
        ) : null
      }
    />
  );

  if (!profilePeople.length) return <EmptyState title={t.noPeople} />;
  if (!followBack.length) return <>{rest.map(row)}</>;
  return (
    <>
      <section aria-label={t.followsYou}>
        <div className="profile-people-head">
          <h3 className="profile-people-title">{t.followsYou}</h3>
          <span className="profile-people-help">{t.followsYouHelp}</span>
        </div>
        {followBack.map(row)}
      </section>
      {rest.length ? (
        <section aria-label={t.friends}>
          <div className="profile-people-head">
            <h3 className="profile-people-title">{t.friends}</h3>
          </div>
          {rest.map(row)}
        </section>
      ) : null}
    </>
  );
}
