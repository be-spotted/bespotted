import { ProfileAvatar } from "../../ui/Avatar";
import { mediaUrlFor } from "../../lib/media";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { useFollowedPeople } from "./useFollowedPeople";
import { SHELL_COPY } from "@shared/i18n/shellCopy";
import { copyOrOriginal } from "@shared/lib/imageSizes";

type NavRailPeopleProps = {
  ctx: MapCtx;
  go: (open: () => void) => () => void;
};

export function NavRailPeople({ ctx, go }: NavRailPeopleProps) {
  const copy = SHELL_COPY[ctx.language];
  const openProfileId = ctx.profileOpen ? (ctx.viewingProfile?.id ?? null) : null;
  const people = useFollowedPeople({
    api: ctx.api,
    userId: ctx.currentUserId,
    enabled: !ctx.readOnlyGuest && !ctx.demo,
    openProfileId,
  });
  if (!people.length) return null;
  const allActive = ctx.profileOpen && !!ctx.viewingProfile?.mine && ctx.profileTab === "following";
  return (
    <section className="nav-rail-people" aria-label={copy.followedPeople}>
      <h2 className="visually-hidden">{copy.followedPeople}</h2>
      <ul className="nav-rail-items">
        {people.map((person) => {
          const active = openProfileId === person.id;
          return (
            <li key={person.id}>
              <button
                type="button"
                className={`nav-rail-person${active ? " active" : ""}`}
                aria-current={active ? "page" : undefined}
                title={person.displayName}
                onClick={go(() => void ctx.openProfile(person.id))}
              >
                <ProfileAvatar avatarUri={mediaUrlFor(copyOrOriginal(person.avatarUrl, person.avatarSmallUrl))} name={person.displayName} size={36} />
                {person.unseen ? <span className="nav-rail-person-dot" aria-hidden="true" /> : null}
                <span className="visually-hidden">
                  {person.unseen ? `${person.displayName}, ${copy.newPost}` : person.displayName}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className={`nav-rail-all${allActive ? " active" : ""}`}
        aria-current={allActive ? "page" : undefined}
        aria-label={copy.allFollowed}
        title={copy.allFollowed}
        onClick={go(() => void ctx.openOwnFollowing())}
      >
        {copy.all}
      </button>
    </section>
  );
}
