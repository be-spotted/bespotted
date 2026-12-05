import type { AppLanguage, Spot } from "@shared/app/types";
import type { TrackEvent } from "@shared/features/map/session/useMapSession";
import { shareText, type ShareTarget } from "@shared/features/share/shareLinks";
import { isLocalOnlySpot } from "@shared/features/spots/storage";
import { SHARE_COPY } from "@shared/i18n/shareCopy";

import { spotDeepLinkFor } from "../../lib/config";

export type ShareCtx = {
  language: AppLanguage;
  track: TrackEvent;
  setSnack: (message: string) => void;
  t: { linkCopied: string };
};

export type ShareMethod = ShareTarget | "copy" | "native";

// Caption and link only: the author is never named, so an anonymous post
// shares exactly what its public page shows.
export const spotShareParts = (spot: Pick<Spot, "id" | "caption">, language: AppLanguage) => ({
  link: spotDeepLinkFor(spot.id),
  text: shareText(spot.caption, SHARE_COPY[language].fallbackText),
});

export const trackShare = (ctx: ShareCtx, spot: Spot, method: ShareMethod) =>
  ctx.track("spot_share_started", { local_only: isLocalOnlySpot(spot), method });

async function copyLink(ctx: ShareCtx, link: string) {
  try {
    await navigator.clipboard.writeText(link);
    ctx.setSnack(ctx.t.linkCopied);
  } catch {
    ctx.setSnack(SHARE_COPY[ctx.language].copyFailed);
  }
}

export async function copySpotLink(ctx: ShareCtx, spot: Spot) {
  trackShare(ctx, spot, "copy");
  await copyLink(ctx, spotShareParts(spot, ctx.language).link);
}

export async function nativeShareSpot(ctx: ShareCtx, spot: Spot) {
  if (!navigator.share) {
    await copySpotLink(ctx, spot);
    return;
  }
  trackShare(ctx, spot, "native");
  const { link, text } = spotShareParts(spot, ctx.language);
  try {
    await navigator.share({ title: "Bespotted", text, url: link });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    await copyLink(ctx, link);
  }
}
