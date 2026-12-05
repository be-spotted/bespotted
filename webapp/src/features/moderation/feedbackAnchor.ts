// The control the feedback note hangs on: the phone's avatar button ("below")
// or the rail's Opinia item ("beside"). Whichever is on screen now.
export type FeedbackAnchor = { rect: DOMRect; side: "below" | "beside" };

export function feedbackAnchor(): FeedbackAnchor | null {
  const el = Array.from(document.querySelectorAll<HTMLElement>("[data-feedback-anchor]")).find(
    (candidate) => candidate.getClientRects().length > 0,
  );
  if (!el) return null;
  return { rect: el.getBoundingClientRect(), side: el.dataset.feedbackAnchor === "beside" ? "beside" : "below" };
}

// Where the phone's avatar button sits, for the moment a sheet still covers it.
export const AVATAR_FALLBACK = { top: 10, right: 10, size: 44 };
