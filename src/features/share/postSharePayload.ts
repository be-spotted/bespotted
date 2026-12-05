import type { AppLanguage, Spot } from "../../app/types";
import { SHARE_COPY } from "../../i18n/shareCopy";
import { spotWebLinkFor } from "../../lib/deepLinks";
import { shareText } from "./shareLinks";

// What the system share sheet gets for a post, as on the web
// (webapp/src/features/share/shareActions.ts): the caption and the post's web
// link. The author is never named, so an anonymous post shares exactly what
// its public page shows. Android reads only the message, so the link ends it.
export function postSharePayload(spot: Pick<Spot, "id" | "caption">, language: AppLanguage) {
  const link = spotWebLinkFor(spot.id);
  const text = shareText(spot.caption, SHARE_COPY[language].fallbackText);
  return { link, title: "Bespotted", message: `${text}\n${link}` };
}
