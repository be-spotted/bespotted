import {
  mdiAccountHeartOutline,
  mdiClockAlertOutline,
  mdiTimerOutline,
} from "@mdi/js";

import type { SpotWithMetrics } from "@shared/app/types";
import { isSpotActive } from "@shared/features/spots/storage";
import { postGoneLabel } from "@shared/features/spots/timeLeft";
import { copyOrOriginal } from "@shared/lib/imageSizes";

import { MdiIcon } from "../../ui/MdiIcon";
import { mediaUrlFor, spotMediaFor } from "../../lib/media";
import { ThreadLine } from "../../ui/ThreadLine";
import { AuthorAvatar } from "../spots/AuthorAvatar";
import { EventTag } from "../spots/EventTag";
import { LikeButton } from "../spots/actions/LikeButton";
import { ReplyButton } from "../spots/actions/ReplyButton";
import { SaveButton } from "../spots/actions/SaveButton";
import { LinkedText } from "../spots/LinkedText";
import { PostCommentPlaceholder, PostComments } from "../spots/PostComments";
import { SpotMedia } from "../spots/SpotMedia";
import { preloadDetailPhoto } from "../spots/detailPhoto";
import { ShareButton } from "../share/ShareMenu";
import { SpotTopicPills } from "../spots/SpotTopicPills";
import { useTopReply } from "../spots/useTopReply";
import {
  forgetTap,
  isSecondTap,
  keepSelectionOnDoubleClick,
  likeByDoubleTap,
  rememberTap,
  tapsThePost,
} from "../spots/doubleTapLike";
import type { MapCtx } from "./controller/useTrustPanelsWeb";
import { useSpotRowHover } from "./useSpotRowHover";

const INTERACTIVE = "button, a, input, video, [role='button']";
// spots.css: a phone row is the column wide and at most 340 px tall; the
// docked panel draws the photo 220 px tall.
const FEED_PHOTO_BOXES = [
  { media: "(max-width: 899px)", width: "calc(100vw - 72px)", maxHeight: 340 },
  { width: "calc(50vw - 160px)", maxHeight: 220 },
];

// onLeave closes the panel hosting the row (profile, saved) before the row
// opens the spot, its replies or a profile on top of it.
export function FeedSpotItem({
  ctx,
  item,
  onLeave,
}: {
  ctx: MapCtx;
  item: SpotWithMetrics;
  onLeave?: () => void;
}) {
  const { t } = ctx;
  const hover = useSpotRowHover(item);
  const anonymous = !!item.isAnonymous;
  const expired = !isSpotActive(item);
  const timeLeft = item.expiresAt ? postGoneLabel(item.expiresAt, ctx.language) : null;
  const open = () => {
    onLeave?.();
    ctx.openSpotDetail(item);
    ctx.mapRef.current?.flyTo({ center: [item.longitude, item.latitude], duration: 500 });
  };
  const openAuthor = () => {
    onLeave?.();
    void ctx.openProfile(item.authorId);
  };
  const handle = !anonymous && item.authorHandle ? ` · @${item.authorHandle}` : null;
  const meta = [
    ctx.formatFeedTimestamp(item.createdAt),
    Number.isFinite(item.distanceKm) ? ctx.formatFeedDistance(item) : null,
  ].filter(Boolean);
  const replies = item.repliesCount ?? 0;
  const { reply: topReply, pending: topReplyPending } = useTopReply(ctx, item);
  return (
    <article
      ref={hover.ref}
      data-spot-id={item.id}
      className={`post-row${hover.source === "map" ? " map-hovered" : ""}`}
      onPointerEnter={hover.onPointerEnter}
      onPointerLeave={hover.onPointerLeave}
      onMouseDown={keepSelectionOnDoubleClick}
      onPointerDown={(event) => {
        // Only a press that opens the post: not thanks, save or share.
        if (tapsThePost(event)) preloadDetailPhoto(item);
      }}
      onClickCapture={(event) => {
        // A tap opens the post at once; a second one soon after thanks for it.
        if (!tapsThePost(event)) forgetTap();
        else if (!isSecondTap(item.id, event, ["row"])) rememberTap(item.id, "row", event);
        else {
          event.preventDefault();
          event.stopPropagation();
          likeByDoubleTap(ctx, item, event);
        }
      }}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest(INTERACTIVE)) return;
        open();
      }}
    >
      <div className="post-gutter">
        <AuthorAvatar
          author={anonymous ? { anonymous: true, label: t.anonymousPost } : { name: item.authorName, avatarUri: mediaUrlFor(copyOrOriginal(item.authorAvatar, item.authorAvatarSmallUrl)) }}
          size={40}
          open={anonymous ? undefined : { label: t.openProfile, onOpen: openAuthor }}
        />
        {topReply || topReplyPending ? <ThreadLine part="down" /> : null}
      </div>
      <div className="post-body">
        <div className="post-meta">
          {anonymous ? (
            <span className="post-author">{t.anonymousAuthor}</span>
          ) : (
            <button type="button" className="post-author" onClick={openAuthor}>
              {item.authorName}
            </button>
          )}
          {handle ? <span className="post-meta-handle">{handle}</span> : null}
          <span className="post-meta-rest">{meta.map((part) => ` · ${part}`).join("")}</span>
        </div>
        <div
          className="post-open"
          role="button"
          tabIndex={0}
          onClick={open}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              open();
            }
          }}
        >
          <p className="post-text">
            <LinkedText
              text={item.caption}
              mentions={item.mentions}
              onOpenProfile={(userId) => void ctx.openProfile(userId)}
              onOpenTopic={(topic) => {
                onLeave?.();
                ctx.openTopicHub(topic);
              }}
            />
          </p>
        </div>
        {/* One fixed order under the text: one status line (the event time,
            the time left, followers only), then the tags, then the media. */}
        {item.isMeetup || (item.expiresAt && (expired || timeLeft)) || item.visibility === "followers" ? (
          <div className="post-status">
            {item.isMeetup ? <EventTag spot={item} format={ctx.formatEventTag} /> : null}
            {expired ? (
              <span className="expired">
                <MdiIcon path={mdiClockAlertOutline} size={14} />
                {t.expiredSpot}
              </span>
            ) : item.expiresAt && timeLeft ? (
              <span title={`${t.activeUntil} ${ctx.formatExpiresAt(item.expiresAt)}`}>
                <MdiIcon path={mdiTimerOutline} size={14} />
                {timeLeft}
              </span>
            ) : null}
            {item.visibility === "followers" ? (
              <span>
                <MdiIcon path={mdiAccountHeartOutline} size={14} />
                {t.composerFollowers}
              </span>
            ) : null}
          </div>
        ) : null}
        {item.topicList.length ? (
          <div className="post-tags">
            <SpotTopicPills ctx={ctx} spot={item} />
          </div>
        ) : null}
        <SpotMedia
          spot={item}
          language={ctx.language}
          className="feed-image"
          boxes={FEED_PHOTO_BOXES}
          onImagePress={open}
          paused={spotMediaFor(item)?.kind === "video" && ctx.fullScreenOpen}
        />
        <div className="post-actions">
          <LikeButton
            liked={!!item.liked}
            own={!!item.mine}
            label={t.thank}
            count={item.likesCount}
            language={ctx.language}
            onToggle={() => void ctx.toggleLike(item)}
          />
          <ReplyButton
            label={t.reply}
            count={replies}
            onClick={() => {
              onLeave?.();
              void ctx.openReplies(item);
            }}
          />
          <div className="post-actions-end">
            <SaveButton
              saved={!!item.saved}
              labels={{ save: t.saveSpot, saved: t.savedSpot }}
              onToggle={() => void ctx.toggleSave(item)}
            />
            <ShareButton ctx={ctx} spot={item} />
          </div>
        </div>
      </div>
      {topReply ? (
        <PostComments ctx={ctx} spot={item} reply={topReply} onLeave={onLeave} />
      ) : topReplyPending ? (
        <PostCommentPlaceholder />
      ) : null}
    </article>
  );
}
