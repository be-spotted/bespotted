import {
  mdiAccountCancel,
  mdiAccountCancelOutline,
  mdiEmailOutline,
} from "@mdi/js";

import type { ProfileTab } from "@shared/app/types";
import { postCountLabel } from "@shared/features/map/spotPin";
import { POST_VIEW_COPY } from "@shared/i18n/postViewCopy";
import { PROFILE_PHOTO_COPY } from "@shared/i18n/profilePhotoCopy";
import { useOperationalFlags } from "@shared/lib/OperationalFlagsProvider";
import { SHELL_COPY } from "@shared/i18n/shellCopy";

import { ProfileAvatar } from "../../ui/Avatar";
import { openPhoto } from "../../ui/PhotoViewer";
import { Button, IconButton } from "../../ui/controls";
import { EmptyState } from "../../ui/EmptyState";
import { RowSkeleton } from "../../ui/RowSkeleton";
import { MoreMenuButton, type MenuItem } from "../../ui/Menu";
import { Sheet, SheetHeader } from "../../ui/Sheet";
import { Tabs } from "../../ui/Tabs";
import { mediaUrlFor, responsiveImageFor } from "../../lib/media";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { ACTION_ICONS } from "../spots/actions/actionIcons";
import { FollowButton } from "./FollowButton";
import { ProfileContent } from "./ProfileContent";
import { useNameScrolledAway } from "./useNameScrolledAway";

// Port of view/ProfileSheet for own and other profiles.
export function ProfileSheet({ ctx }: { ctx: MapCtx }) {
  const { t, displayedProfile: profile } = ctx;
  const flags = useOperationalFlags();
  const { away: nameAway, nameRef } = useNameScrolledAway();
  // A guest sees the same buttons; each opens the sign-in prompt.
  const writeVisible = ctx.messagesAvailable || (ctx.readOnlyGuest && flags.directMessagesEnabled);
  if (!ctx.profileOpen) return null;
  const tabs: Array<{ key: ProfileTab; label: string }> = [
    { key: "spots", label: t.profilePosts },
    { key: "friends", label: t.friends },
    { key: "following", label: t.following },
  ];
  const coverUrl = ctx.displayedProfileCover;
  const hasCover = !!(coverUrl || profile.coverUrl);
  const avatarUrl = mediaUrlFor(ctx.displayedProfileAvatar);
  // Drawn from the server's copies; the photo viewer opens the originals.
  const coverPicture =
    profile.coverUrl && coverUrl === mediaUrlFor(profile.coverUrl)
      ? responsiveImageFor({ original: profile.coverUrl, medium: profile.coverMediumUrl }, 600)
      : null;
  const avatarPicture =
    profile.avatarUrl && ctx.displayedProfileAvatar === profile.avatarUrl
      ? mediaUrlFor(profile.avatarThumbUrl || profile.avatarSmallUrl || profile.avatarUrl)
      : avatarUrl;
  const photoCopy = PROFILE_PHOTO_COPY[ctx.language];
  // Rare and risky actions on someone's profile wait in the header's menu.
  const moreItems: MenuItem[] = [
    { key: "report", label: t.reportUser, icon: ACTION_ICONS.report, run: () => ctx.askProfileReport(profile) },
    {
      key: "block",
      label: profile.isBlocked ? t.unblockProfile : t.blockProfile,
      icon: profile.isBlocked ? mdiAccountCancel : mdiAccountCancelOutline,
      tone: profile.isBlocked ? undefined : "danger",
      run: () => void ctx.blockProfile(profile.id, profile.isBlocked),
    },
  ];
  // The name shows once: in the header only after the profile's own name
  // has scrolled under it, or while the profile is still loading.
  const headerName = profile.partial || nameAway;
  return (
    <Sheet label={t.profile} className={`profile-sheet${headerName ? " header-name" : ""}`}>
      <SheetHeader
        nav={{
          kind: "back",
          language: ctx.language,
          onClick: () => ctx.navigateBack(() => ctx.setProfileOpen(false)),
        }}
        title={ctx.displayedProfileName || t.profile}
        subtitle={postCountLabel(profile.spotsCount, ctx.language)}
      >
        {!profile.mine ? <MoreMenuButton label={POST_VIEW_COPY[ctx.language].more} items={moreItems} /> : null}
      </SheetHeader>
      <div className="sheet-scroll">
        {/* Made from the posts while the server's copy loads, the profile does
            not know its cover yet: one placeholder row, then the header paints
            once, with or without its cover. */}
        {profile.partial ? (
          <div className="profile-header-pending">
            <RowSkeleton label={SHELL_COPY[ctx.language].loading} shape="row" rows={1} />
          </div>
        ) : (
          <>
            {/* No cover photo, no cover box: with the server's copy it is known
                before the header paints, so nothing shifts. */}
            {hasCover ? (
              <div className="profile-cover">
                {coverUrl ? (
                  <button
                    type="button"
                    className="photo-open profile-cover-open"
                    aria-label={photoCopy.cover}
                    onClick={() => openPhoto({ src: coverUrl, alt: photoCopy.cover, language: ctx.language })}
                  >
                    <img
                      src={coverPicture?.src ?? coverUrl}
                      srcSet={coverPicture?.srcSet}
                      sizes={coverPicture?.srcSet ? "(max-width: 899px) 100vw, 50vw" : undefined}
                      alt=""
                      className="profile-cover-image"
                    />
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className={`profile-header${hasCover ? "" : " no-cover"}`}>
              <div className="profile-avatar-row">
                {avatarUrl ? (
                  <button
                    type="button"
                    className="profile-avatar-ring profile-avatar-open"
                    aria-label={photoCopy.avatar}
                    onClick={() => openPhoto({ src: avatarUrl, alt: ctx.displayedProfileName, language: ctx.language })}
                  >
                    <ProfileAvatar avatarUri={avatarPicture} name={ctx.displayedProfileName} size={hasCover ? 88 : 72} />
                  </button>
                ) : (
                  <span className="profile-avatar-ring">
                    <ProfileAvatar avatarUri={null} name={ctx.displayedProfileName} size={hasCover ? 88 : 72} />
                  </span>
                )}
                {profile.mine ? (
                  !ctx.readOnlyGuest ? (
                    <div className="profile-header-actions">
                      <Button mode="outlined" compact className="pill-button" onClick={ctx.openProfileEditor}>
                        {t.editProfile}
                      </Button>
                    </div>
                  ) : null
                ) : (
                  <div className="profile-header-actions">
                    {writeVisible && !profile.isBlocked ? (
                      <IconButton
                        icon={mdiEmailOutline}
                        className="outlined"
                        label={ctx.messagesCopy.write}
                        onClick={() =>
                          ctx.openChat({
                            userId: profile.id,
                            displayName: ctx.displayedProfileName,
                            handle: profile.handle ?? "",
                            avatarUrl: ctx.displayedProfileAvatar,
                          })
                        }
                      />
                    ) : null}
                    <FollowButton
                      person={profile}
                      copy={t}
                      onToggle={() => void ctx.followProfile(profile.id, profile.isFollowing)}
                    />
                  </div>
                )}
              </div>
              <h3 className="profile-name" ref={nameRef}>{ctx.displayedProfileName}</h3>
              <span className="profile-handle">{ctx.displayedProfileHandle}</span>
              {ctx.displayedProfileStatus ? (
                <span className="profile-status">{ctx.displayedProfileStatus}</span>
              ) : null}
              {ctx.displayedProfileBio ? <p className="profile-bio">{ctx.displayedProfileBio}</p> : null}
            </div>
          </>
        )}
        {ctx.readOnlyGuest && ctx.guestProfilesMissing ? (
          <EmptyState title={t.profileGuestPrompt} />
        ) : (
          <>
            <Tabs tabs={tabs} current={ctx.profileTab} label={t.profile} onSelect={ctx.setProfileTab} />
            <ProfileContent ctx={ctx} />
          </>
        )}
      </div>
    </Sheet>
  );
}
