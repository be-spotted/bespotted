import { SHELL_COPY } from "@shared/i18n/shellCopy";

import type { MapCtx } from "./controller/useTrustPanelsWeb";

// One quiet line after the last post of a list: the way to report a bug or
// an idea, without a banner. Never in the phone's card row. A guest gets the
// sign-in prompt from it, since the form needs an account.
export function FeedEndNote({ ctx }: { ctx: Pick<MapCtx, "language" | "demo" | "feedbackAvailable" | "openFeedback"> }) {
  if (ctx.demo || !ctx.feedbackAvailable) return null;
  const copy = SHELL_COPY[ctx.language];
  return (
    <p className="feed-end-note">
      {copy.feedEndNote}{" "}
      <button type="button" className="text-link" onClick={() => ctx.openFeedback()}>
        {copy.feedEndLink}
      </button>
    </p>
  );
}
