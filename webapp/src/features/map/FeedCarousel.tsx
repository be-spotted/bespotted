import { memo, useEffect, useRef } from "react";
import type { HTMLAttributes } from "react";

import type { SpotWithMetrics } from "@shared/app/types";

import { markOrigin } from "../../ui/tapOrigin";
import { openPhoto } from "../../ui/PhotoViewer";
import { imageUrlFor, mediaUrlFor, spotMediaFor } from "../../lib/media";
import { AuthorAvatar } from "../spots/AuthorAvatar";
import { preloadDetailPhoto } from "../spots/detailPhoto";
import { FeedCardStatus } from "./FeedCardStatus";
import { useSpotHoverSource, useSpotHoverStore } from "./spotHover";
import { useCardsEntry } from "./useCardsEntry";
import { useFeedCardFocus } from "./useFeedCardFocus";
import type { FeedRow } from "./useFeedRowMemory";
import type { MapCtx } from "./controller/useTrustPanelsWeb";
import { FEED_CARD_COPY } from "@shared/i18n/feedCardCopy";
import { PICTURE_COPY } from "@shared/i18n/pictureCopy";
import { copyOrOriginal, spotImage, spotPictures } from "@shared/lib/imageSizes";
import { useStagedCount } from "./useStagedCount";

const WHEEL_STEP_MS = 260;

type CardFormat = Pick<MapCtx, "language" | "formatFeedTimestamp" | "formatFeedDistance" | "formatEventTag">;

// Memoized on stable inputs: a render of the map screen (the map settling
// after a swipe) must not render every card in the row again.
const FeedCard = memo(function FeedCard({
  item,
  anonymousLabel,
  anonymousName,
  language,
  formatFeedTimestamp,
  formatFeedDistance,
  formatEventTag,
  onOpen,
}: CardFormat & {
  item: SpotWithMetrics;
  anonymousLabel: string;
  anonymousName: string;
  onOpen: (spot: SpotWithMetrics) => void;
}) {
  const copy = FEED_CARD_COPY[language];
  const inView = useSpotHoverSource(item.id) === "feed";
  const anonymous = !!item.isAnonymous;
  const media = spotMediaFor(item);
  const picture = media?.kind === "image" ? mediaUrlFor(media.url) : null;
  // The card is about 112 px wide; the photo viewer opens the original.
  const cardPicture = media?.kind === "image" ? imageUrlFor(spotImage(item, media.url), 112) : null;
  const pictures = media?.kind === "image" ? spotPictures(item) : [];
  const gallery = pictures.length > 1 ? pictures.flatMap((image) => mediaUrlFor(image.original) ?? []) : undefined;
  const meta = [
    formatFeedTimestamp(item.createdAt),
    Number.isFinite(item.distanceKm) ? formatFeedDistance(item) : null,
  ].filter(Boolean);
  return (
    <div data-spot-id={item.id} className={`feed-card${inView ? " in-view" : ""}`}>
      <button
        type="button"
        className="feed-card-open"
        onPointerDown={() => preloadDetailPhoto(item)}
        onClick={(event) => {
          markOrigin(event.currentTarget.closest(".feed-card"));
          onOpen(item);
        }}
      >
        <AuthorAvatar
          author={anonymous ? { anonymous: true, label: anonymousLabel } : { name: item.authorName, avatarUri: mediaUrlFor(copyOrOriginal(item.authorAvatar, item.authorAvatarSmallUrl)) }}
          size={36}
        />
        <span className="feed-card-body">
          <span className="feed-card-meta">
            <span className="feed-card-author">{anonymous ? anonymousName : item.authorName}</span>
            {meta.map((part, index) => (
              <span key={index} className="feed-card-part">{` · ${part}`}</span>
            ))}
          </span>
          <span className="feed-card-text">{item.caption}</span>
          <FeedCardStatus item={item} language={language} formatEventTag={formatEventTag} />
        </span>
      </button>
      {picture ? (
        <button
          type="button"
          className="feed-card-photo"
          aria-label={gallery ? `${copy.openPhoto}, ${PICTURE_COPY[language].count(gallery.length)}` : copy.openPhoto}
          onClick={() => openPhoto({ src: picture, alt: copy.photo, language, gallery, index: 0 })}
        >
          <img
            src={cardPicture ?? picture}
            alt=""
            loading="lazy"
            draggable={false}
            onError={(event) => event.currentTarget.classList.add("failed")}
          />
          {gallery ? <span className="picture-count">1/{gallery.length}</span> : null}
        </button>
      ) : null}
    </div>
  );
});

// Phone map state: the feed as one row of post cards under the map. A swipe
// goes to the next post in the feed and the map follows; a swipe up opens the list.
export function FeedCarousel({
  ctx,
  row,
  dragHandlers,
  active = true,
}: {
  ctx: MapCtx;
  row: FeedRow;
  dragHandlers: HTMLAttributes<HTMLDivElement>;
  active?: boolean;
}) {
  const { listRef, rowHandlers, step } = useFeedCardFocus(ctx, row);
  const hoverStore = useSpotHoverStore();
  const lastWheel = useRef(0);
  const pressedAt = useRef({ x: 0, y: 0 });
  const { entry, finish } = useCardsEntry();
  const shown = useStagedCount(ctx.displayedSpots, row.memory.current.cardId);
  const latest = useRef({ spots: ctx.displayedSpots, record: ctx.recordSpotImpression });
  latest.current = { spots: ctx.displayedSpots, record: ctx.recordSpotImpression };
  useEffect(() => {
    if (!active || !hoverStore) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let currentId: string | null = null;
    const sync = () => {
      const hover = hoverStore.get();
      const nextId = hover?.source === "feed" ? hover.id : null;
      if (nextId === currentId) return;
      clearTimeout(timer);
      currentId = nextId;
      if (!nextId) return;
      timer = setTimeout(() => {
        const spot = latest.current.spots.find((item) => item.id === nextId);
        if (spot) latest.current.record(spot);
      }, 500);
    };
    sync();
    const unsub = hoverStore.subscribe(sync);
    return () => {
      clearTimeout(timer);
      unsub();
    };
  }, [active, hoverStore]);
  return (
    <div
      className={`feed-cards${entry === "done" ? "" : ` ${entry}`}`}
      ref={listRef}
      {...rowHandlers}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) finish();
      }}
      onClickCapture={(event) => {
        // The end of a sheet drag or a swipe is not a tap on the card under it.
        const { x, y } = pressedAt.current;
        if (event.detail !== 0 && Math.max(Math.abs(event.clientX - x), Math.abs(event.clientY - y)) > 8) {
          event.stopPropagation();
        }
      }}
      onWheel={(event) => {
        // A mouse wheel turns one card at a time; a trackpad scrolls sideways itself.
        if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
        if (event.timeStamp - lastWheel.current < WHEEL_STEP_MS) return;
        lastWheel.current = event.timeStamp;
        step(event.deltaY > 0 ? 1 : -1);
      }}
      {...dragHandlers}
      onPointerDown={(event) => {
        pressedAt.current = { x: event.clientX, y: event.clientY };
        dragHandlers.onPointerDown?.(event);
      }}
    >
      {ctx.displayedSpots.slice(0, shown).map((item) => (
        <FeedCard
          key={item.id}
          item={item}
          anonymousLabel={ctx.t.anonymousPost}
          anonymousName={ctx.t.anonymousAuthor}
          language={ctx.language}
          formatFeedTimestamp={ctx.formatFeedTimestamp}
          formatFeedDistance={ctx.formatFeedDistance}
          formatEventTag={ctx.formatEventTag}
          onOpen={ctx.openSpotDetail}
        />
      ))}
    </div>
  );
}
