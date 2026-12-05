const LOCAL_MEDIA_SCHEMES = ["file:", "content:", "data:"];

// Parsing a URL takes about a millisecond on a phone, and every row, card and
// pin asks for the same few addresses on every render.
// An inline picture (data:) is not worth keeping as a key.
const REMEMBERED_URLS = 1000;
const REMEMBERED_LENGTH = 2000;
const remembered = <Result>(compute: (raw: string) => Result) => {
  const results = new Map<string, Result>();
  return (raw: string): Result => {
    if (raw.length > REMEMBERED_LENGTH) return compute(raw);
    const known = results.get(raw);
    if (known !== undefined || results.has(raw)) return known as Result;
    const result = compute(raw);
    if (results.size >= REMEMBERED_URLS) results.clear();
    results.set(raw, result);
    return result;
  };
};

const cacheKeyOf = remembered((raw: string) => {
  if (LOCAL_MEDIA_SCHEMES.some((scheme) => raw.startsWith(scheme))) return raw;
  try {
    const url = new URL(raw, "https://bespotted.local");
    return `bespotted-media:${url.host}${url.pathname}`;
  } catch {
    return `bespotted-media:${raw.split(/[?#]/, 1)[0]}`;
  }
});

export const stableMediaCacheKey = (value?: string | null) => {
  const raw = value?.trim();
  return raw ? cacheKeyOf(raw) : undefined;
};

export const cachedMediaSource = (value?: string | null) => {
  const uri = value?.trim();
  if (!uri) return null;
  return { uri, cacheKey: stableMediaCacheKey(uri) };
};

export const externalAvatarUrlForForm = (value?: string | null) => {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
};

const urlResolver = remembered((apiUrl: string) => remembered((raw: string): string | null => {
  if (LOCAL_MEDIA_SCHEMES.some((scheme) => raw.startsWith(scheme))) return raw;
  if (!raw.includes(":")) {
    return `${apiUrl}${raw.startsWith("/") ? raw : `/${raw}`}`;
  }
  try {
    const url = new URL(raw);
    if (url.protocol === "https:") return url.toString();
    const api = new URL(apiUrl);
    if (
      url.protocol === "http:" &&
      api.protocol === "http:" &&
      url.origin === api.origin
    ) {
      return url.toString();
    }
  } catch {}
  return null;
}));

export const resolveMediaUrl = (
  value: string | null | undefined,
  apiUrl: string,
) => {
  const raw = value?.trim();
  return raw ? urlResolver(apiUrl)(raw) : null;
};

// A canvas read sends Origin and can get another answer than an <img> for the
// same URL (the bytes instead of a storage redirect). Both carry Vary: Origin,
// so under one URL they evict each other from the HTTP cache; the marker gives
// the canvas read its own cache entry. The API ignores the extra parameter.
export const canvasMediaUrl = (url: string | null, apiUrl: string) => {
  if (!url?.startsWith(`${apiUrl}/uploads/`)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}canvas=1`;
};

// Unix seconds after which the API refuses a signed media URL; null when the
// URL is not signed.
const expiryOf = remembered((value: string) => {
  const query = value.split("#", 1)[0]?.split("?")[1];
  if (!query) return null;
  const expires = Number(new URLSearchParams(query).get("expires"));
  return Number.isFinite(expires) && expires > 0 ? expires : null;
});

export const signedMediaExpiry = (value?: string | null) => (value ? expiryOf(value) : null);

const SIGNED_SPOT_MEDIA = [
  "authorAvatar",
  "authorAvatarSmallUrl",
  "imageUrl",
  "imageSmallUrl",
  "imageThumbUrl",
  "imageMediumUrl",
  "mediaUrl",
] as const;

type SignedSpotMedia = Partial<Record<(typeof SIGNED_SPOT_MEDIA)[number], string | null>> & {
  expiresAt?: string | null;
  mediaKind?: string | null;
  mediaMime?: string | null;
  // Signed with imageUrl's expiry, so they lapse together.
  pictures?: unknown[];
};

// When a list must be fetched again so its pictures keep loading: the earliest
// signed URL that lapses before its post. One that lapses with its post goes
// away with the post, and one lapsing before `notBefore` was not renewed by
// the last fetch, so fetching again would not help either.
export const mediaRefreshDueAt = (spots: readonly SignedSpotMedia[], notBefore = 0) => {
  let due: number | null = null;
  for (const spot of spots) {
    const postEnd = spot.expiresAt ? Date.parse(spot.expiresAt) / 1000 : Infinity;
    for (const field of SIGNED_SPOT_MEDIA) {
      const expires = signedMediaExpiry(spot[field]);
      if (expires === null || expires < notBefore || expires >= postEnd - 1) continue;
      if (due === null || expires < due) due = expires;
    }
  }
  return due;
};

const SIGNED_AVATARS: readonly (typeof SIGNED_SPOT_MEDIA)[number][] = ["authorAvatar", "authorAvatarSmallUrl"];
const NOT_AVATARS = SIGNED_SPOT_MEDIA.filter((field) => !SIGNED_AVATARS.includes(field));
let keepPictures = false;

const isVideoPost = (spot: SignedSpotMedia) =>
  spot.mediaKind === "video" || !!spot.mediaMime?.trim().toLowerCase().startsWith("video/");

// For a client that caches pictures by their path (the app's expo-image):
// there a lapsed address still shows the stored picture, while a null one
// shows no picture until the fresh list, and the rows move when it comes. A
// video is not cached that way, so a video post drops its lapsed media and
// keeps only the avatar.
export const keepLapsedPictures = (keep = true) => {
  keepPictures = keep;
};

const droppedMediaOf = (spot: SignedSpotMedia) => (!keepPictures ? SIGNED_SPOT_MEDIA : isVideoPost(spot) ? NOT_AVATARS : null);

// A list shown from a cache may be older than its signed URLs. Asking for one
// that lapsed only earns a 403, so it is dropped and the picture comes with
// the fresh list. Use it on cached lists only: it trusts the device clock.
export const withoutLapsedMedia = <T extends SignedSpotMedia>(spots: T[], nowSeconds = Date.now() / 1000): T[] =>
  spots.map((spot) => {
    const dropped = droppedMediaOf(spot);
    if (!dropped) return spot;
    const lapsed = dropped.filter((field) => {
      const expires = signedMediaExpiry(spot[field]);
      return expires !== null && expires <= nowSeconds;
    });
    if (!lapsed.length) return spot;
    const fresh = { ...spot };
    for (const field of lapsed) fresh[field] = null as T[typeof field];
    if (lapsed.includes("imageUrl") && fresh.pictures) fresh.pictures = [];
    return fresh;
  });
