import { useEffect, useRef, useState } from "react";
import { mdiChevronLeft, mdiChevronRight } from "@mdi/js";

import type { AppLanguage } from "@shared/app/types";
import { PICTURE_COPY } from "@shared/i18n/pictureCopy";
import type { SizedImage } from "@shared/lib/imageSizes";

import { IconButton } from "../../ui/controls";
import { mediaUrlFor, responsiveImageFor, showWhileLoading, sizesFor, type ImageBox } from "../../lib/media";

// The box keeps one height for the whole post: that of its tallest picture,
// between 16:9 and 4:5, so swiping never moves what is under it.
const WIDEST = 9 / 16;
const TALLEST = 5 / 4;

const reservedRatio = (pictures: SizedImage[]) => {
  const ratios = pictures
    .filter((picture) => picture.width && picture.height)
    .map((picture) => (picture.height as number) / (picture.width as number));
  const tallest = ratios.length ? Math.max(...ratios) : 1;
  return Math.min(TALLEST, Math.max(WIDEST, tallest));
};

// A post's pictures in a row that scrolls sideways and snaps, with native
// scrolling. Each slide loads its medium copy when it comes near; a tap opens
// the photo viewer on that picture, after the double tap wait.
export function PostCarousel({
  pictures,
  language,
  boxes,
  onOpen,
}: {
  pictures: SizedImage[];
  language: AppLanguage;
  boxes: readonly ImageBox[];
  onOpen: (index: number) => void;
}) {
  const copy = PICTURE_COPY[language];
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const count = pictures.length;
  const frame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const track = trackRef.current;
      if (!track || !track.clientWidth) return;
      const at = Math.round(Math.abs(track.scrollLeft) / track.clientWidth);
      setIndex(Math.min(count - 1, Math.max(0, at)));
    });
  };

  const go = (target: number) => {
    const track = trackRef.current;
    if (!track) return;
    const next = Math.min(count - 1, Math.max(0, target));
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left: next * track.clientWidth, behavior: reduced ? "auto" : "smooth" });
  };

  return (
    <div
      className="post-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label={copy.pictures}
      tabIndex={0}
      style={{ aspectRatio: `1 / ${reservedRatio(pictures)}` }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") go(index - 1);
        else if (event.key === "ArrowRight") go(index + 1);
        else return;
        event.preventDefault();
      }}
    >
      <div
        className="post-carousel-track"
        ref={trackRef}
        onScroll={onScroll}
        // The row is the gesture's owner: nothing under it reads it as a drag.
        onPointerDown={(event) => event.stopPropagation()}
        onTouchStart={(event) => event.stopPropagation()}
      >
        {pictures.map((picture, at) => {
          const image = responsiveImageFor(picture, 480);
          const label = copy.position(at + 1, count);
          return (
            <button
              key={picture.original}
              type="button"
              className="media-press post-carousel-slide"
              aria-label={label}
              aria-hidden={at === index ? undefined : true}
              tabIndex={-1}
              onClick={() => onOpen(at)}
            >
              <img
                src={image?.src ?? mediaUrlFor(picture.original) ?? undefined}
                srcSet={image?.srcSet}
                sizes={image?.srcSet ? sizesFor(boxes, picture) : undefined}
                width={image?.width}
                height={image?.height}
                alt={label}
                loading={at === 0 ? "eager" : "lazy"}
                fetchPriority={at === 0 ? "high" : undefined}
                ref={at === 0 ? showWhileLoading(mediaUrlFor(picture.thumb)) : undefined}
                draggable={false}
              />
            </button>
          );
        })}
      </div>
      <IconButton
        icon={mdiChevronLeft}
        label={copy.previous}
        className="post-carousel-arrow previous"
        disabled={index === 0}
        onClick={() => go(index - 1)}
      />
      <IconButton
        icon={mdiChevronRight}
        label={copy.next}
        className="post-carousel-arrow next"
        disabled={index === count - 1}
        onClick={() => go(index + 1)}
      />
      <div className="post-carousel-dots" aria-hidden="true">
        {pictures.map((picture, at) => (
          <span key={picture.original} className={at === index ? "current" : undefined} />
        ))}
      </div>
      <span className="visually-hidden" aria-live="polite">
        {copy.position(index + 1, count)}
      </span>
    </div>
  );
}
