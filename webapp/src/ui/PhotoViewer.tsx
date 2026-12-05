import { mdiChevronLeft, mdiChevronRight, mdiClose } from "@mdi/js";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { PHOTO_VIEWER_COPY } from "@shared/i18n/photoViewerCopy";

import { openHistoryLayer } from "../lib/backHistory";
import { IconButton } from "./controls";
import { enterLayer, leaveLayer } from "./sheetGrow";
import { usePhotoGestures } from "./usePhotoGestures";

// `gallery` holds every picture of the post in order and `index` the one to
// show first; one picture loads at a time.
type Photo = {
  src: string;
  alt: string;
  language: "pl" | "en";
  gallery?: string[];
  index?: number;
};

let current: Photo | null = null;
let release: (() => void) | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function closePhoto() {
  if (!current) return;
  current = null;
  release?.();
  release = null;
  emit();
}

// The viewer is one layer of the back history, so Back closes the photo and
// not the panel under it.
export function openPhoto(photo: Photo) {
  if (current) return;
  current = photo;
  release = openHistoryLayer(closePhoto);
  emit();
}

// A push notification link sends its own popstate (useWebPush): the photo
// closes and the link still opens the post.
const onPop = (event: PopStateEvent) => {
  if (!event.isTrusted) closePhoto();
};
window.addEventListener("popstate", onPop);
// A dev edit re-runs this module; without this the old listener would stay.
import.meta.hot?.dispose(() => window.removeEventListener("popstate", onPop));

export function PhotoViewerHost() {
  const photo = useSyncExternalStore(subscribe, () => current);
  const layerRef = useRef<HTMLDivElement>(null);
  // The photo grows out of the picture that was tapped and shrinks back into
  // it. A ref, not an effect: it lets go before the layer leaves the page.
  const growRef = useCallback((node: HTMLDivElement | null) => {
    layerRef.current = node;
    if (!node) return;
    enterLayer(node);
    return () => {
      layerRef.current = null;
      leaveLayer(node);
    };
  }, []);
  const [index, setIndex] = useState(0);
  const sources = photo?.gallery?.length ? photo.gallery : photo ? [photo.src] : [];
  const count = sources.length;
  const at = Math.min(index, Math.max(0, count - 1));
  const step = (delta: number) => setIndex((value) => Math.min(count - 1, Math.max(0, value + delta)));
  const latestStep = useRef(step);
  latestStep.current = step;
  const gestures = usePhotoGestures({ onStep: step, onTap: closePhoto, swipeable: count > 1, resetKey: photo });

  useEffect(() => {
    if (!photo) return;
    setIndex(photo.index ?? 0);
    const previous = document.activeElement as HTMLElement | null;
    layerRef.current?.querySelector<HTMLButtonElement>(".photo-viewer-close")?.focus();
    // Capture phase: Escape closes the photo first, not the panel under it.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        event.stopPropagation();
        latestStep.current(event.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      // Tab stays on the viewer's own buttons.
      if (event.key === "Tab") {
        const buttons = Array.from(layerRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
        const position = buttons.indexOf(document.activeElement as HTMLButtonElement);
        event.preventDefault();
        buttons[(position + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closePhoto();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      previous?.focus?.();
    };
  }, [photo]);

  if (!photo) return null;
  const copy = PHOTO_VIEWER_COPY[photo.language];
  const several = count > 1;
  return (
    <div
      ref={growRef}
      className="photo-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={photo.alt}
      {...gestures.handlers}
    >
      <IconButton icon={mdiClose} label={copy.close} className="photo-viewer-close" onClick={closePhoto} />
      {/* Shown once decoded: a large photo never paints as a growing strip. */}
      <img
        key={sources[at]}
        ref={gestures.imageRef}
        className="photo-viewer-image"
        src={sources[at]}
        alt={photo.alt}
        draggable={false}
        decoding="async"
        onLoad={(event) => event.currentTarget.classList.add("ready")}
        onError={(event) => event.currentTarget.classList.add("ready")}
      />
      {several ? (
        <>
          <span className="photo-viewer-position md-label-large" aria-live="polite">
            {at + 1} / {count}
          </span>
          <span className="photo-viewer-nav" onClick={(event) => event.stopPropagation()}>
            <IconButton icon={mdiChevronLeft} label={copy.previous} className="photo-viewer-step previous" disabled={at === 0} onClick={() => step(-1)} />
            <IconButton icon={mdiChevronRight} label={copy.next} className="photo-viewer-step next" disabled={at === count - 1} onClick={() => step(1)} />
          </span>
        </>
      ) : null}
    </div>
  );
}
