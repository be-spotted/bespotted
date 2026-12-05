import type { LiveFeedPlatform } from "@shared/features/map/feed/useLiveFeed";
import type { LiveStreamHandlers } from "@shared/features/map/feed/liveSpotStream";

export function openEventSourceStream(url: string, handlers: LiveStreamHandlers) {
  const source = new EventSource(url);
  const forward = (event: MessageEvent<string>) => handlers.onEvent({ event: event.type, data: event.data });
  source.addEventListener("spots", forward);
  source.addEventListener("resync", forward);
  source.onopen = () => handlers.onOpen();
  source.onerror = () => {
    handlers.onInterrupt();
    // The browser retries a dropped stream itself, but not a refused one.
    if (source.readyState === EventSource.CLOSED) {
      source.close();
      handlers.onEnd("refused");
    }
  };
  return () => source.close();
}

// The stream stays open in a hidden tab; a change heard there reloads the list
// once the tab is seen again.
export const browserLiveFeed = (url: string): LiveFeedPlatform => ({
  url,
  openStream: typeof EventSource === "undefined" ? null : openEventSourceStream,
  held: () => document.hidden,
  watch: (sync) => {
    sync.start();
    const onVisibility = () => {
      if (!document.hidden) sync.resume();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  },
});
