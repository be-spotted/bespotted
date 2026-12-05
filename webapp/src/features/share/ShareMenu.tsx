import {
  mdiDotsHorizontal,
  mdiEmailOutline,
  mdiFacebook,
  mdiLinkVariant,
  mdiSend,
  mdiShareVariantOutline,
  mdiWhatsapp,
} from "@mdi/js";
import { type RefObject } from "react";

import type { Spot } from "@shared/app/types";
import { prefersNativeShare, SHARE_TARGETS, shareTargetUrl, type ShareTarget } from "@shared/features/share/shareLinks";
import { SHARE_COPY } from "@shared/i18n/shareCopy";

import { Menu, useMenu, type MenuItem } from "../../ui/Menu";
import { PostActionButton } from "../spots/actions/PostActionButton";
import { copySpotLink, nativeShareSpot, spotShareParts, trackShare, type ShareCtx } from "./shareActions";

// @mdi/js has no X logo; this is the Simple Icons one (CC0), scaled to the 20 px MDI glyph box.
const X_LOGO =
  "M17.52 3.32h2.94l-6.43 7.35L21.6 20.68h-5.92l-4.64 -6.07 -5.31 6.07H2.78l6.88 -7.86L2.4 3.32h6.08l4.19 5.55ZM16.49 18.92h1.63L7.59 4.99H5.84Z";

const TARGET_ICONS: Record<ShareTarget, string> = {
  whatsapp: mdiWhatsapp,
  telegram: mdiSend,
  x: X_LOGO,
  facebook: mdiFacebook,
  email: mdiEmailOutline,
};

function ShareMenu({
  anchor,
  ctx,
  spot,
  onClose,
}: {
  anchor: RefObject<HTMLButtonElement | null>;
  ctx: ShareCtx;
  spot: Spot;
  onClose: (refocus: boolean) => void;
}) {
  const copy = SHARE_COPY[ctx.language];
  const { link, text } = spotShareParts(spot, ctx.language);
  const items: MenuItem[] = [
    { key: "copy", label: copy.copyLink, icon: mdiLinkVariant, run: () => void copySpotLink(ctx, spot) },
    ...SHARE_TARGETS.map((target) => ({
      key: target,
      label: copy[target],
      icon: TARGET_ICONS[target],
      href: shareTargetUrl(target, link, text, copy.subject),
      external: target !== "email",
      run: () => trackShare(ctx, spot, target),
    })),
    ...(typeof navigator.share === "function"
      ? [{ key: "more", label: copy.more, icon: mdiDotsHorizontal, run: () => void nativeShareSpot(ctx, spot) }]
      : []),
  ];
  return <Menu anchor={anchor} label={copy.menu} items={items} onClose={onClose} />;
}

const coarsePointer = () => window.matchMedia("(pointer: coarse)").matches;

// One share control for the feed row and the post view.
export function ShareButton({ ctx, spot }: { ctx: ShareCtx; spot: Spot }) {
  const menu = useMenu<HTMLButtonElement>();
  return (
    <>
      <PostActionButton
        buttonRef={menu.anchorRef}
        icon={mdiShareVariantOutline}
        label={SHARE_COPY[ctx.language].share}
        menu={{ expanded: menu.open }}
        onClick={() => {
          if (prefersNativeShare(typeof navigator.share === "function", coarsePointer())) {
            void nativeShareSpot(ctx, spot);
            return;
          }
          menu.toggle();
        }}
      />
      {menu.open ? <ShareMenu anchor={menu.anchorRef} ctx={ctx} spot={spot} onClose={menu.close} /> : null}
    </>
  );
}
