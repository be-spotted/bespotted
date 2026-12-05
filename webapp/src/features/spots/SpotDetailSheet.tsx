import { Fragment, useEffect, useRef } from "react";

import { SUPPORT_COPY } from "@shared/features/moderation/supportCopy";
import { isPastEvent } from "@shared/features/spots/eventTime";
import { postGoneLabel } from "@shared/features/spots/timeLeft";

import { openPhoto } from "../../ui/PhotoViewer";
import { HeaderPerson } from "../../ui/HeaderPerson";
import { MoreMenuButton, type MenuItem } from "../../ui/Menu";
import { Sheet, SheetHeader } from "../../ui/Sheet";
import { mediaUrlFor } from "../../lib/media";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { ShareButton } from "../share/ShareMenu";
import { AuthorAvatar } from "./AuthorAvatar";
import { EventTag } from "./EventTag";
import { LinkedText } from "./LinkedText";
import { ACTION_ICONS } from "./actions/actionIcons";
import { LikeButton } from "./actions/LikeButton";
import { PostActionButton } from "./actions/PostActionButton";
import { ReplyButton } from "./actions/ReplyButton";
import { SaveButton } from "./actions/SaveButton";
import { InlineRepliesSection, InlineReplyComposer } from "./InlineReplies";
import { OpenInAppLink } from "./OpenInAppLink";
import { SpotMedia } from "./SpotMedia";
import { SpotTopicPills } from "./SpotTopicPills";
import { DOUBLE_TAP_MS, keepSelectionOnDoubleClick } from "./doubleTapLike";
import { usePostDoubleTap } from "./usePostDoubleTap";
import { PICTURE_COPY } from "@shared/i18n/pictureCopy";
import { POST_VIEW_COPY } from "@shared/i18n/postViewCopy";
import { copyOrOriginal, spotPictures } from "@shared/lib/imageSizes";
import { PostCarousel } from "./PostCarousel";
import { DETAIL_PHOTO_BOXES } from "./detailPhoto";

// Port of view/SpotDetailSheet with the inline replies section.
export function SpotDetailSheet({ ctx }: { ctx: MapCtx }) {
  const { selected, replying, openReplies, t, language } = ctx;

  const photoTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(photoTimer.current), [selected?.id]);
  usePostDoubleTap(ctx, selected, () => clearTimeout(photoTimer.current));

  useEffect(() => {
    if (selected && replying?.id !== selected.id) void openReplies(selected);
  }, [replying?.id, selected?.id]);

  if (!selected) return null;
  const anonymous = !!selected.isAnonymous;
  const moderationCopy = SUPPORT_COPY[language];
  const copy = POST_VIEW_COPY[language];
  const pictures = spotPictures(selected);
  const photoAlt = PICTURE_COPY[language].postImage;
  // Waits out a double tap, which thanks instead of opening the photo.
  const openAfterTap = (src: string, index = 0) => {
    clearTimeout(photoTimer.current);
    const gallery = pictures.length > 1 ? pictures.flatMap((picture) => mediaUrlFor(picture.original) ?? []) : undefined;
    photoTimer.current = setTimeout(
      () => openPhoto({ src, language, alt: photoAlt, gallery, index }),
      DOUBLE_TAP_MS,
    );
  };

  const moreItems: MenuItem[] = [
    ...(!ctx.readOnlyGuest && (selected.mine || ctx.demo)
      ? [{ key: "edit", label: t.editPost, icon: ACTION_ICONS.edit, run: () => ctx.openSpotEditor(selected) }]
      : []),
    ...(!selected.mine
      ? [{ key: "report", label: t.reportPost, icon: ACTION_ICONS.report, run: () => ctx.askReport(selected) }]
      : []),
  ];
  const meta = [
    ctx.formatDetailTimestamp(selected.createdAt),
    Number.isFinite(selected.distanceKm) ? ctx.formatSpotDistance(selected) : null,
    selected.expiresAt ? postGoneLabel(selected.expiresAt, language) : null,
    selected.visibility === "followers" ? ctx.visibilityLabelFor(selected.visibility) : null,
  ].filter(Boolean);
  // The replies and their field are right under the post: the reply button
  // goes to the field (a guest gets the sign-in prompt).
  const focusReply = () => {
    if (!ctx.canInteract("reply")) return;
    document.querySelector<HTMLTextAreaElement>(".detail-sheet .reply-input")?.focus();
  };

  const goBack = () => ctx.navigateBack(ctx.closeSpotDetail);

  return (
    // On a phone another post is a new screen: it grows from its row.
    <Sheet key={ctx.wide ? "detail" : selected.id} label={t.post} className="detail-sheet" onPullBack={goBack}>
      <SheetHeader
        nav={{ kind: "back", language, onClick: goBack }}
        center={
          anonymous ? (
            <HeaderPerson
              picture={<AuthorAvatar author={{ anonymous: true, label: t.anonymousPost }} size={40} />}
              name={t.anonymousAuthor}
            />
          ) : (
            <HeaderPerson
              picture={
                <AuthorAvatar
                  author={{ name: selected.authorName, avatarUri: mediaUrlFor(ctx.selectedAvatarUrl === selected.authorAvatar ? copyOrOriginal(selected.authorAvatar, selected.authorAvatarSmallUrl) : ctx.selectedAvatarUrl) }}
                  size={40}
                />
              }
              name={selected.authorName}
              handle={ctx.selectedAuthorHandle}
              open={{ label: t.openProfile, onOpen: () => void ctx.openProfile(selected.authorId) }}
            />
          )
        }
      >
        <MoreMenuButton label={copy.more} items={moreItems} />
      </SheetHeader>
      <div className="sheet-scroll">
        <div className="detail-body" onMouseDown={keepSelectionOnDoubleClick}>
          {selected.authorShadowed ? (
            <span className="moderation-chip md-label-small">{moderationCopy.accountShadowed}</span>
          ) : null}
          <p className="detail-caption">
            <LinkedText
              text={selected.caption}
              mentions={selected.mentions}
              onOpenProfile={(userId) => void ctx.openProfile(userId)}
              onOpenTopic={ctx.openTopicHub}
            />
          </p>
          {selected.isMeetup ? (
            <div className="detail-event">
              <EventTag spot={selected} format={ctx.formatEventTag} />
            </div>
          ) : null}
          <SpotTopicPills ctx={ctx} spot={selected} expanded />
          {pictures.length > 1 ? (
            <PostCarousel
              key={selected.id}
              pictures={pictures}
              language={language}
              boxes={DETAIL_PHOTO_BOXES}
              onOpen={(index) => openAfterTap(mediaUrlFor(pictures[index].original) ?? "", index)}
            />
          ) : (
            <SpotMedia
              key={selected.id}
              spot={selected}
              language={language}
              className="detail-media"
              boxes={DETAIL_PHOTO_BOXES}
              opened
              onImagePress={(src) => openAfterTap(src)}
            />
          )}
          {selected.isMeetup && !isPastEvent(selected, Date.now()) ? (
            <p className="md-body-small muted detail-safety">{t.meetupSafetyNote}</p>
          ) : null}
          <p className="detail-meta">
            {meta.map((part, index) => (
              <Fragment key={index}>
                {index ? " · " : null}
                <span className="detail-meta-part">{part}</span>
              </Fragment>
            ))}
          </p>
          <OpenInAppLink spotId={selected.id} language={language} />
        </div>
        <div className="post-actions detail-action-bar">
          <LikeButton
            liked={!!selected.liked}
            own={!!selected.mine}
            label={t.thank}
            count={selected.likesCount}
            language={ctx.language}
            onToggle={() => void ctx.toggleLike(selected)}
          />
          <ReplyButton label={t.reply} count={selected.repliesCount ?? 0} onClick={focusReply} />
          <div className="post-actions-end">
            <PostActionButton
              icon={ACTION_ICONS.showOnMap}
              label={copy.showOnMap}
              onClick={() => ctx.showSpotOnMap(selected)}
            />
            <SaveButton
              saved={!!selected.saved}
              labels={{ save: t.saveSpot, saved: t.savedSpot }}
              onToggle={() => void ctx.toggleSave(selected)}
            />
            <ShareButton ctx={ctx} spot={selected} />
          </div>
        </div>
        {replying?.id === selected.id ? <InlineRepliesSection ctx={ctx} /> : null}
      </div>
      <InlineReplyComposer ctx={ctx} />
    </Sheet>
  );
}
