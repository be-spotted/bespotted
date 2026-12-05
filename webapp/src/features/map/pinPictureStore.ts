import { stableMediaCacheKey } from "@shared/lib/mediaUrl";
import { SPOT_PIN } from "@shared/features/map/spotPin";

import { canvasMediaUrlFor } from "../../lib/media";
import { BoundedCache, coverSquare } from "@shared/features/map/spotPinPicture";

// Pin images are drawn at the screen's pixel ratio, so they stay sharp on a 3x
// phone, and never below 2x, so a zoomed desktop page stays sharp too.
export const PIN_IMAGE_SCALE =
  typeof window === "undefined" ? 2 : Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1)));
// Pictures are kept only at the size of a pin's face, never as the full photo.
const PICTURE_PX = Math.ceil(SPOT_PIN.FACE * 2 * PIN_IMAGE_SCALE);
const MAX_PICTURES = 200;
const MAX_LOADS = 6;

// A picture scaled so its short side fills the face, and the square of it the face shows.
export type PinPicture = { image: ImageBitmap; x: number; y: number; size: number };

const pictures = new BoundedCache<PinPicture>(MAX_PICTURES);
// Media URLs are signed and expire, so a picture is known by its path and
// loaded from the newest URL seen for it.
const urls = new BoundedCache<string>(MAX_PICTURES * 4);
let failedUrls = new BoundedCache<true>(MAX_PICTURES * 4);
const failedKeys = new Set<string>();
const loading = new Set<string>();
const queue: string[] = [];
const listeners = new Set<(key: string) => void>();

export const pictureKeyFor = (source: string) => {
  const url = canvasMediaUrlFor(source);
  if (!url) return null;
  const key = stableMediaCacheKey(url) ?? url;
  urls.set(key, url);
  return key;
};

// The pictures' files stay across visits, keyed by their stable path, so a
// pin on a return visit has its face at once instead of waiting for the
// network (signed URLs change every load, so the HTTP cache never hits).
const STORE = "bespotted-pin-pictures-v1";
const STORE_LIMIT = 300;
let storeWrites = 0;
const storeUrl = (key: string) => `https://pin-picture.invalid/${encodeURIComponent(key)}`;
const openStore = () => (typeof caches === "undefined" ? null : caches.open(STORE).catch(() => null));

const storedBlob = async (key: string) => {
  const store = await openStore();
  const response = await store?.match(storeUrl(key)).catch(() => undefined);
  return response ? response.blob() : null;
};

const keepBlob = async (key: string, blob: Blob) => {
  const store = await openStore();
  if (!store) return;
  await store.put(storeUrl(key), new Response(blob)).catch(() => undefined);
  if (++storeWrites % 20 !== 0) return;
  const keys = await store.keys().catch(() => []);
  for (const old of keys.slice(0, Math.max(0, keys.length - STORE_LIMIT))) await store.delete(old);
};

// Decoded and scaled down off the main thread. The result is a bitmap in
// memory, so pin images, which are read back pixel by pixel, never wait for
// the GPU the way a canvas source makes them.
const loadPicture = async (key: string, url: string): Promise<PinPicture> => {
  let blob = await storedBlob(key);
  if (!blob) {
    const response = await fetch(url, { mode: "cors" });
    if (!response.ok) throw new Error(`picture ${response.status}`);
    blob = await response.blob();
    void keepBlob(key, blob);
  }
  let image = await createImageBitmap(blob, { resizeWidth: PICTURE_PX, resizeQuality: "high" });
  if (image.height < PICTURE_PX) {
    image.close();
    image = await createImageBitmap(blob, { resizeHeight: PICTURE_PX, resizeQuality: "high" });
  }
  return { image, ...coverSquare(image.width, image.height) };
};

const pump = () => {
  while (loading.size < MAX_LOADS && queue.length) {
    const key = queue.shift() as string;
    const url = urls.get(key);
    if (!url || pictures.get(key)) continue;
    loading.add(key);
    void loadPicture(key, url)
      .then((picture) => pictures.set(key, picture))
      .catch(() => {
        failedUrls.set(url, true);
        failedKeys.add(key);
      })
      .then(() => {
        // Ready or failed, the pin is drawn again: with its face, or with
        // its letter once the picture cannot load.
        for (const listener of listeners) listener(key);
      })
      .finally(() => {
        loading.delete(key);
        pump();
      });
  }
};

// The face as drawn on a pin, or null while it loads or when it cannot load.
export const pinPicture = (key: string) => {
  const picture = pictures.get(key);
  if (picture) return picture;
  const url = urls.get(key);
  if (url && !failedUrls.get(url) && !loading.has(key) && !queue.includes(key)) {
    queue.push(key);
    pump();
  }
  return null;
};

// The picture cannot load (or the post has none to load): the pin shows its letter.
export const pinPictureFailed = (key: string) => {
  const url = urls.get(key);
  return !url || !!failedUrls.get(url);
};

export const onPinPictureReady = (listener: (key: string) => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

// Asks for every one of these pictures that is not in yet, in this order.
export const loadPinPictures = (keys: Iterable<string>) => {
  for (const key of keys) pinPicture(key);
};

// A picture that failed on a lost connection or in a page the phone put to
// sleep loads again once the network or the page is back; the pins showing
// its letter are drawn again when it arrives.
const retryFailedPictures = () => {
  if (!failedKeys.size) return;
  const keys = [...failedKeys];
  failedKeys.clear();
  failedUrls = new BoundedCache<true>(MAX_PICTURES * 4);
  loadPinPictures(keys);
};

if (typeof window !== "undefined" && typeof document !== "undefined") {
  window.addEventListener("online", retryFailedPictures);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") retryFailedPictures();
  });
}
