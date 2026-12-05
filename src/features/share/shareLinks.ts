export const SHARE_TEXT_MAX = 120;

export type ShareTarget = "whatsapp" | "telegram" | "x" | "facebook" | "email";

// Messenger is left out: its only link form without a Meta app id is the
// undocumented fb-messenger:// scheme, and phones reach it through the
// native share sheet anyway.
export const SHARE_TARGETS: readonly ShareTarget[] = ["whatsapp", "telegram", "x", "facebook", "email"];

// Counts code points, so an emoji is never cut in half.
export function shareText(caption: string | null | undefined, fallback: string, max = SHARE_TEXT_MAX) {
  const chars = Array.from((caption ?? "").replace(/\s+/g, " ").trim());
  if (!chars.length) return fallback;
  if (chars.length <= max) return chars.join("");
  const cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > cut.length * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function shareTargetUrl(target: ShareTarget, link: string, text: string, subject: string) {
  const enc = encodeURIComponent;
  switch (target) {
    case "whatsapp":
      return `https://wa.me/?text=${enc(`${text}\n${link}`)}`;
    case "telegram":
      return `https://t.me/share/url?url=${enc(link)}&text=${enc(text)}`;
    case "x":
      return `https://x.com/intent/tweet?text=${enc(text)}&url=${enc(link)}`;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`;
    case "email":
      return `mailto:?subject=${enc(subject)}&body=${enc(`${text}\n\n${link}`)}`;
  }
}

// Phones keep one tap to their own share sheet; a mouse gets the menu.
export const prefersNativeShare = (canShare: boolean, coarsePointer: boolean) =>
  canShare && coarsePointer;
