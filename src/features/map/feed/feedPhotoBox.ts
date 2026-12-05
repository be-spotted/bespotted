// A feed row's photo takes the content column's full width; a tall one is cut
// to its middle at 300 (webapp/src/styles/spots.css, img.feed-image). Without
// a stored size it is a 16:9 box, so the row has its final height before the
// picture loads.
export const FEED_PHOTO_MAX_HEIGHT = 300;

export function feedPhotoBox(columnWidth: number, size?: { width?: number | null; height?: number | null } | null) {
  const width = Math.max(0, Math.floor(columnWidth));
  const known = !!size?.width && !!size.height && size.width > 0 && size.height > 0;
  const ratio = known ? (size.width as number) / (size.height as number) : 16 / 9;
  return { width, height: Math.min(FEED_PHOTO_MAX_HEIGHT, Math.round(width / ratio)) };
}
