import { useState } from "react";

import { resolveMediaUrl } from "@shared/lib/mediaUrl";

import { API_URL } from "../../config";
import { COPY } from "../../copy";
import { useNearViewport } from "../../ui/useNearViewport";

const VIDEO = /\.(mp4|webm|mov|m4v)(\?|$)/i;
const SIZE = 120;

function VideoThumb({ url, poster }: { url: string; poster: string | null }) {
  const [playing, setPlaying] = useState(false);
  const [box, near] = useNearViewport<HTMLButtonElement>();
  if (playing) {
    return (
      <div className="thumb thumb-playing">
        <video src={url} controls autoPlay playsInline preload="auto" aria-label={COPY.browseVideo} />
      </div>
    );
  }
  return (
    <button
      ref={box}
      type="button"
      className="thumb thumb-video"
      aria-label={COPY.browsePlayVideo}
      onClick={() => setPlaying(true)}
    >
      {poster && near ? (
        <img className="thumb-poster" src={poster} alt="" width={SIZE} height={SIZE} loading="lazy" decoding="async" />
      ) : null}
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 8.2v7.6l6-3.8z" fill="currentColor" />
      </svg>
      <span className="small">{COPY.browseVideo}</span>
    </button>
  );
}

function PhotoThumb({ url }: { url: string }) {
  const [box, near] = useNearViewport<HTMLDivElement>();
  return (
    <div ref={box} className="thumb">
      {near ? <img src={url} alt="" width={SIZE} height={SIZE} loading="lazy" decoding="async" /> : null}
    </div>
  );
}

// Every picture of a post with several, in order, in the same square.
function PictureGrid({ urls }: { urls: string[] }) {
  const [box, near] = useNearViewport<HTMLDivElement>();
  return (
    <div ref={box} className="thumb thumb-grid" aria-label={COPY.browsePictures}>
      {urls.map((url) => (near ? <img key={url} src={url} alt="" loading="lazy" decoding="async" /> : <span key={url} />))}
    </div>
  );
}

// A photo shows its 320 px copy and a video its poster's, both only when the
// card is about to be seen. The video itself loads only when played.
export function SpotThumb({
  mediaUrl,
  pictureUrl,
  pictureUrls = [],
}: {
  mediaUrl: string | null | undefined;
  pictureUrl: string | null | undefined;
  pictureUrls?: string[];
}) {
  const url = resolveMediaUrl(mediaUrl, API_URL);
  if (!url) return null;
  const several = pictureUrls.flatMap((each) => resolveMediaUrl(each, API_URL) ?? []);
  if (several.length > 1) return <PictureGrid urls={several} />;
  const picture = resolveMediaUrl(pictureUrl, API_URL);
  return VIDEO.test(url) ? <VideoThumb url={url} poster={picture} /> : <PhotoThumb url={picture ?? url} />;
}
