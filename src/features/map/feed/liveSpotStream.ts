// React Native has no EventSource, but its XMLHttpRequest hands over a text
// body piece by piece when an onprogress listener is set, on Android and iOS.

export type LiveStreamEvent = { event: string; data: string };

// `refused`: the stream never opened (offline, busy server, a deploy).
// `dropped`: it was open and then ended.
export type LiveStreamEnd = "refused" | "dropped";

export type LiveStreamHandlers = {
  onOpen: () => void;
  onEvent: (event: LiveStreamEvent) => void;
  // The stream broke and its transport opens it again by itself (a browser's
  // EventSource): onOpen follows once it is back.
  onInterrupt: () => void;
  onEnd: (end: LiveStreamEnd) => void;
};

type StreamRequest = Pick<
  XMLHttpRequest,
  "abort" | "getResponseHeader" | "open" | "send" | "setRequestHeader" | "readyState" | "status" | "responseText"
> & {
  onreadystatechange: ((...args: never[]) => unknown) | null;
  onprogress: ((...args: never[]) => unknown) | null;
  onloadend: ((...args: never[]) => unknown) | null;
};

export type LiveStreamOptions = {
  createRequest?: () => StreamRequest;
  now?: () => number;
  idleMs?: number;
};

// The body of an XMLHttpRequest only grows, so a long-lived stream starts over
// past this size.
const MAX_BODY_CHARS = 512 * 1024;
// The server pings every 20 s. Android connects and reads without a timeout,
// so a request that went silent (a network change without a reset) is closed here.
const IDLE_MS = 50_000;
// A stream that ends this soon after it opened (a portal page, a server going
// down) counts as refused, so it is not reopened in a tight loop.
const MIN_LIFETIME_MS = 10_000;
// On iOS the native request gets its id a moment after send(), and an abort
// before that does not reach it; a second abort later does.
const LATE_ABORT_MS = 1_000;

// Splits server-sent events out of text that arrives in pieces of any size.
export function createSseParser(onEvent: (event: LiveStreamEvent) => void) {
  let pending = "";
  let event = "";
  let data: string[] = [];
  return (chunk: string) => {
    pending += chunk;
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      if (line === "") {
        if (data.length) onEvent({ event: event || "message", data: data.join("\n") });
        event = "";
        data = [];
        continue;
      }
      if (line.startsWith(":")) continue;
      const colon = line.indexOf(":");
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? "" : line.slice(colon + 1);
      if (value.startsWith(" ")) value = value.slice(1);
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
    }
  };
}

export function openLiveSpotStream(url: string, handlers: LiveStreamHandlers, options: LiveStreamOptions = {}) {
  const request = (options.createRequest ?? (() => new XMLHttpRequest()))();
  const now = options.now ?? Date.now;
  const idleMs = options.idleMs ?? IDLE_MS;
  const parse = createSseParser(handlers.onEvent);
  let openedAt: number | null = null;
  let seen = 0;
  let closed = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  const close = () => {
    if (closed) return false;
    closed = true;
    clearTimeout(idleTimer);
    request.onreadystatechange = null;
    request.onprogress = null;
    request.onloadend = null;
    const beforeHeaders = request.readyState < 2;
    request.abort();
    if (beforeHeaders) setTimeout(() => request.abort(), LATE_ABORT_MS);
    return true;
  };
  const end = (kind: LiveStreamEnd) => {
    if (close()) handlers.onEnd(kind);
  };
  const watchIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => end(openedAt === null ? "refused" : "dropped"), idleMs);
  };
  const read = () => {
    if (closed || openedAt === null) return;
    watchIdle();
    const text = request.responseText;
    if (text.length > seen) {
      parse(text.slice(seen));
      seen = text.length;
    }
    if (seen > MAX_BODY_CHARS) end("dropped");
  };

  request.onreadystatechange = () => {
    if (closed || openedAt !== null || request.readyState < 2) return;
    const type = request.getResponseHeader("content-type") ?? "";
    if (request.status !== 200 || !type.startsWith("text/event-stream")) {
      end("refused");
      return;
    }
    openedAt = now();
    handlers.onOpen();
    read();
  };
  request.onprogress = read;
  // Text that arrived was read on progress; after an error the body holds the
  // error message instead.
  request.onloadend = () => {
    end(openedAt !== null && now() - openedAt >= MIN_LIFETIME_MS ? "dropped" : "refused");
  };
  request.open("GET", url);
  request.setRequestHeader("Accept", "text/event-stream");
  request.setRequestHeader("Cache-Control", "no-cache");
  request.send();
  watchIdle();

  return () => {
    close();
  };
}
