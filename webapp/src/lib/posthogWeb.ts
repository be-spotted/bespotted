import {
  type AnalyticsPropertyValue,
  isSafeAnalyticsEventName,
  sanitizeAnalyticsProperties,
} from "@shared/lib/analyticsConsent";
import { redactPostHogEvent } from "@shared/lib/posthogPrivacy";

import { errorKey, exceptionList, type ExceptionMechanism } from "./webErrors";

// A small PostHog capture client for the web app. It sends only events that
// passed the shared event contract, never builds a person profile, sets no
// cookies and stores its random install id only after consent.

const INSTALL_ID_KEY = "bespotted.analytics.web.id";
const FLUSH_DELAY_MS = 2_000;
const MAX_QUEUE = 50;
// A crash loop must not flood the project: each distinct error goes once,
// and a page sends a few at most.
const MAX_EXCEPTIONS = 10;

type QueuedEvent = {
  event: string;
  distinct_id: string;
  timestamp: string;
  properties: Record<string, unknown>;
};

export type PostHogWebClient = {
  capture: (event: string, properties?: Record<string, AnalyticsPropertyValue>) => void;
  captureException: (error: unknown, mechanism: ExceptionMechanism) => void;
  shutdown: () => void;
};

const randomId = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");

function installId() {
  try {
    const stored = window.localStorage.getItem(INSTALL_ID_KEY);
    if (stored) return stored;
    const created = randomId();
    window.localStorage.setItem(INSTALL_ID_KEY, created);
    return created;
  } catch {
    return randomId();
  }
}

// Session keys written only after consent (entryContext.ts, signInAttempt.ts).
const SESSION_KEYS = ["bespotted.analytics.entry", "bespotted.auth.started"];

/** Withdrawn consent forgets the install id and the visit labels, so a later opt-in starts fresh. */
export function forgetPostHogInstall() {
  try {
    window.localStorage.removeItem(INSTALL_ID_KEY);
    for (const key of SESSION_KEYS) window.sessionStorage.removeItem(key);
  } catch {
    // Storage may be blocked; nothing was kept then.
  }
}

export function createPostHogWebClient({
  key,
  host,
  baseProperties,
}: {
  key: string;
  host: string;
  baseProperties: () => Record<string, AnalyticsPropertyValue>;
}): PostHogWebClient {
  const distinctId = installId();
  let queue: QueuedEvent[] = [];
  let timer: number | null = null;
  let closed = false;
  const sentErrors = new Set<string>();

  const flush = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    if (queue.length === 0) return;
    const batch = queue;
    queue = [];
    void fetch(`${host}/batch/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: key, batch }),
      keepalive: true,
      credentials: "omit",
    }).catch(() => {
      // Analytics never blocks the app; a lost batch is dropped.
    });
  };

  const onHidden = () => {
    if (document.visibilityState === "hidden") flush();
  };
  document.addEventListener("visibilitychange", onHidden);
  window.addEventListener("pagehide", flush);

  const enqueue = (event: string, properties: Record<string, unknown>) => {
    queue.push({
      event,
      distinct_id: distinctId,
      timestamp: new Date().toISOString(),
      properties: {
        ...properties,
        $process_person_profile: false,
        $geoip_disable: true,
        $lib: "bespotted-web",
      },
    });
  };

  return {
    capture(event, properties) {
      if (closed || !isSafeAnalyticsEventName(event)) return;
      enqueue(event, { ...sanitizeAnalyticsProperties({ ...baseProperties(), ...properties }) });
      if (queue.length >= MAX_QUEUE) flush();
      else if (timer === null) timer = window.setTimeout(flush, FLUSH_DELAY_MS);
    },
    // Sent at once: the page may be about to fail or unmount the client.
    captureException(error, mechanism) {
      const key = errorKey(error);
      if (closed || sentErrors.size >= MAX_EXCEPTIONS || sentErrors.has(key)) return;
      sentErrors.add(key);
      const { properties } = redactPostHogEvent({
        event: "$exception",
        properties: { $exception_list: exceptionList(error, mechanism), $exception_level: "error" },
      });
      enqueue("$exception", { ...sanitizeAnalyticsProperties(baseProperties()), ...properties });
      flush();
    },
    shutdown() {
      closed = true;
      queue = [];
      if (timer !== null) window.clearTimeout(timer);
      timer = null;
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", flush);
    },
  };
}
