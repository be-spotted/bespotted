// Coarse labels for where a visit came from: the campaign tag of a shared link
// (`?src=`), the kind of referring site, an in-app browser and the kind of page
// opened first. No URL, id or referrer address is kept.

export const SOURCE_PARAMS = ["src", "utm_source"];

const REFERRER_KINDS: [RegExp, string][] = [
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "facebook"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(discord\.com|discord\.gg|discordapp\.com)$/, "discord"],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "x"],
  [/(^|\.)(tiktok\.com)$/, "tiktok"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
  [/(^|\.)(reddit\.com)$/, "reddit"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)be-spotted\.org$/, "website"],
];

export function entrySource(search: string) {
  const params = new URLSearchParams(search);
  for (const name of SOURCE_PARAMS) {
    const value = params.get(name)?.trim().toLowerCase();
    if (!value) continue;
    return /^[a-z0-9_-]{1,32}$/.test(value) ? value : "other";
  }
  return "none";
}

export function referrerKind(referrer: string, ownOrigin: string) {
  if (!referrer) return "direct";
  let host: string;
  try {
    const url = new URL(referrer);
    if (url.origin === ownOrigin) return "internal";
    host = url.hostname.toLowerCase();
  } catch {
    return "other";
  }
  return REFERRER_KINDS.find(([pattern]) => pattern.test(host))?.[1] ?? "other";
}

export function inAppBrowser(userAgent: string) {
  if (/FBAN|FBAV|FB_IAB|FBIOS|Messenger/i.test(userAgent)) return "facebook";
  if (/Instagram/i.test(userAgent)) return "instagram";
  if (/; wv\)/.test(userAgent)) return "webview";
  return "none";
}

export function landingKind(pathname: string) {
  if (/^\/spots\/[^/]+\/?$/.test(pathname)) return "spot_link";
  if (pathname === "/" || pathname === "") return "home";
  return "other";
}
