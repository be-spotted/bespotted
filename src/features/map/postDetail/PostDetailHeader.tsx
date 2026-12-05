import React from "react";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { copyOrOriginal } from "../../../lib/imageSizes";
import { mediaUrlFor } from "../../../lib/media";
import { HeaderPerson } from "../../../ui/lists/HeaderPerson";
import { MoreMenuButton, type MenuItem } from "../../../ui/overlays/Menu";
import { SheetHeader } from "../../../ui/overlays/Sheet";
import { AuthorAvatar } from "../../spots/AuthorAvatar";
import { ACTION_ICONS } from "../../spots/actions/actionIcons";
import { postMenuKeys } from "./postDetailMeta";

const PICTURE = 40;

export type PostDetailHeaderCopy = {
  anonymousAuthor: string;
  anonymousPost: string;
  editPost: string;
  more: string;
  openProfile: string;
  reportPost: string;
};

// webapp/src/features/spots/SpotDetailSheet.tsx header: back, who wrote it
// (the incognito mark for an anonymous post, never the picture) and the
// "more" menu with edit or report.
export function PostDetailHeader({
  spot,
  handle,
  avatarUrl,
  copy,
  language,
  readOnlyGuest,
  demo,
  onBack,
  onOpenProfile,
  onEdit,
  onReport,
}: {
  spot: SpotWithMetrics;
  handle: string;
  avatarUrl: string | null;
  copy: PostDetailHeaderCopy;
  language: AppLanguage;
  readOnlyGuest: boolean;
  demo: boolean;
  onBack: () => void;
  onOpenProfile: () => void;
  onEdit: () => void;
  onReport: () => void;
}) {
  const items: MenuItem[] = postMenuKeys(spot, readOnlyGuest, demo).map((key) =>
    key === "edit"
      ? { key, label: copy.editPost, icon: ACTION_ICONS.edit, onPress: onEdit }
      : { key, label: copy.reportPost, icon: ACTION_ICONS.report, onPress: onReport },
  );
  const anonymous = !!spot.isAnonymous;
  const picture = avatarUrl === spot.authorAvatar ? copyOrOriginal(spot.authorAvatar, spot.authorAvatarSmallUrl) : avatarUrl;
  return (
    <SheetHeader
      nav={{ kind: "back", language, onPress: onBack }}
      center={
        anonymous ? (
          <HeaderPerson
            picture={<AuthorAvatar author={{ anonymous: true, label: copy.anonymousPost }} size={PICTURE} />}
            name={copy.anonymousAuthor}
          />
        ) : (
          <HeaderPerson
            picture={<AuthorAvatar author={{ name: spot.authorName, avatarUri: mediaUrlFor(picture) }} size={PICTURE} />}
            name={spot.authorName}
            handle={handle}
            open={{ label: copy.openProfile, onOpen: onOpenProfile }}
          />
        )
      }
    >
      <MoreMenuButton label={copy.more} items={items} />
    </SheetHeader>
  );
}
