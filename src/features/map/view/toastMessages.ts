import type { AppLanguage } from "../../../app/types";
import { COPY } from "../../../i18n/copy";
import { SHARE_COPY } from "../../../i18n/shareCopy";
import { MAP_COPY } from "../mapCopy";
import { REPLY_COPY } from "../replies/replyCopy";

export type ToastKind = "info" | "error" | "redundant";

// Confirmations of what the screen already shows: the post is on the map, the
// profile shows the new photo, the deleted post or reply is gone.
const REDUNDANT_KEYS = new Set([
  "published",
  "profileSaved",
  "avatarSaved",
  "avatarRemoved",
  "spotEditSaved",
  "spotDeleted",
  "coverSaved",
  "legalAccepted",
  "deleted",
]);

const ERROR_KEY = /(Failed|Unavailable|Denied|TooLarge|Unsupported|OnlyOwn|NeedsLogin|Expired|NotFound|TooSoon|Paused)$/;

const LANGUAGES: AppLanguage[] = ["pl", "en"];

function toastKinds(): Map<string, ToastKind> {
  const kinds = new Map<string, ToastKind>();
  for (const language of LANGUAGES) {
    const sources: Record<string, unknown>[] = [
      COPY[language],
      MAP_COPY[language],
      REPLY_COPY[language],
      SHARE_COPY[language],
    ];
    for (const source of sources) {
      for (const [key, text] of Object.entries(source)) {
        if (typeof text !== "string" || kinds.has(text)) continue;
        if (REDUNDANT_KEYS.has(key)) kinds.set(text, "redundant");
        else if (ERROR_KEY.test(key)) kinds.set(text, "error");
      }
    }
  }
  return kinds;
}

const KINDS = toastKinds();

// A message the copy does not know (a server's own error text) is shown as is.
export const toastKind = (text: string): ToastKind => KINDS.get(text) ?? "info";
