// The server keeps at most 2048 px and the pictures of one post share a 25 MB
// upload, so a large phone photo goes out at the size the server keeps.
const SHRINK_ABOVE_BYTES = 3 * 1024 * 1024;
const LONG_SIDE = 2048;
const QUALITY = 0.9;

const encode = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));

export async function shrinkPicture(file: File): Promise<File> {
  if (file.size <= SHRINK_ABOVE_BYTES || !/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    // Browsers apply the photo's orientation when they decode it.
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    // iOS gives no context past its canvas memory limit; encoding then
    // returns an all-black picture.
    const context = canvas.getContext("2d");
    if (context) context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = context ? await encode(canvas) : null;
    canvas.width = 0;
    canvas.height = 0;
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${name}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}
