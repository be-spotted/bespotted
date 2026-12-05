import type { Spot } from "../../app/types";
import type { SpotPinFace } from "./spotPin";

type PictureSpot = Pick<
  Spot,
  | "authorAvatar"
  | "authorAvatarSmallUrl"
  | "imageUrl"
  | "imageSmallUrl"
  | "isAnonymous"
  | "mediaKind"
  | "mediaUrl"
>;

// What a round pin on the web map shows instead of its letter: the post's
// photo (a video's poster), else the author's picture. An anonymous post never
// shows its author's picture, and a meetup keeps its hour.
export const pinPictureSource = (spot: PictureSpot, face: SpotPinFace["kind"]): string | null => {
  if (face === "time") return null;
  // The small copies are what the points route sends, so both share one URL.
  const photo =
    spot.imageSmallUrl?.trim() ||
    spot.imageUrl?.trim() ||
    (spot.mediaKind === "image" ? spot.mediaUrl?.trim() : "");
  if (photo) return photo;
  if (spot.isAnonymous || face === "anonymous") return null;
  return spot.authorAvatarSmallUrl?.trim() || spot.authorAvatar?.trim() || null;
};

// The middle square of a picture, so it fills the circle like object-fit: cover.
export const coverSquare = (width: number, height: number) => {
  const size = Math.min(width, height);
  return { x: (width - size) / 2, y: (height - size) / 2, size };
};

// Least recently used goes first once the cache is full.
export class BoundedCache<V> {
  private readonly items = new Map<string, V>();
  private readonly limit: number;

  constructor(limit: number) {
    this.limit = limit;
  }

  get(key: string) {
    const value = this.items.get(key);
    if (value === undefined) return undefined;
    this.items.delete(key);
    this.items.set(key, value);
    return value;
  }

  set(key: string, value: V) {
    this.items.delete(key);
    this.items.set(key, value);
    while (this.items.size > this.limit) {
      const oldest = this.items.keys().next().value as string;
      this.items.delete(oldest);
    }
  }

  get size() {
    return this.items.size;
  }
}
