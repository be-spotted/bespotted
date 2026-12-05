import type { Spot } from "../../app/types";
import type { BespottedApi } from "../../lib/api/client";
import type { ScheduledSpot } from "../../lib/api/types";
import type { UploadProgress } from "../../lib/api/uploadProgress";
import { externalAvatarUrlForForm, mediaBlobForForm } from "../../lib/media";
import type { SpotDraft } from "./useSpotDraft";

type PublishSpotOptions = {
  api: BespottedApi;
  authorAvatar: string | null;
  authorName: string;
  draft: SpotDraft;
  preparedTopics: string;
  /** How much of each picture, in order, has gone out: 0 to 1. */
  onPictureProgress?: (sent: number[]) => void;
};

type SpotUpload = { form: FormData; fileSizes: number[] };

// The text fields go first and the files after them in order, so the bytes
// sent so far fill the pictures one after another.
const pictureProgress = (
  fileSizes: number[],
  report: ((sent: number[]) => void) | undefined,
): UploadProgress | undefined => {
  if (!report || !fileSizes.length) return undefined;
  const files = fileSizes.reduce((sum, size) => sum + size, 0);
  return (sent, total) => {
    let before = Math.max(0, total - files);
    report(
      fileSizes.map((size) => {
        const done = size ? Math.min(1, Math.max(0, (sent - before) / size)) : 1;
        before += size;
        return done;
      }),
    );
  };
};

async function spotForm({
  authorAvatar,
  authorName,
  draft,
  preparedTopics,
}: Omit<PublishSpotOptions, "api" | "onPictureProgress">): Promise<SpotUpload> {
  const form = new FormData();
  form.append("latitude", String(draft.coordinate[1]));
  form.append("longitude", String(draft.coordinate[0]));
  form.append("caption", draft.caption.trim());
  form.append("author_name", authorName);
  form.append("topics", preparedTopics);
  form.append("is_meetup", String(draft.isMeetup));
  form.append("is_anonymous", String(draft.isAnonymous ?? false));
  form.append("ttl_hours", String(draft.ttlHours));
  form.append("visibility", draft.visibility);
  if (draft.meetupAt.trim()) form.append("meetup_at", draft.meetupAt.trim());
  if (draft.isMeetup && draft.meetupStartsAt) form.append("meetup_starts_at", draft.meetupStartsAt);
  const externalAvatar = externalAvatarUrlForForm(authorAvatar);
  if (externalAvatar) form.append("author_avatar", externalAvatar);
  const fileSizes: number[] = [];
  const assets = draft.mediaAsset ? [draft.mediaAsset, ...draft.extraPictures] : [];
  for (const asset of assets) {
    const mediaUpload = await mediaBlobForForm(asset, "spot");
    form.append("media", mediaUpload.blob, mediaUpload.fileName);
    fileSizes.push(mediaUpload.blob.size);
  }
  return { form, fileSizes };
}

export async function publishSpot({
  api,
  onPictureProgress,
  ...options
}: PublishSpotOptions): Promise<Spot> {
  const { form, fileSizes } = await spotForm(options);
  return api.spots.create(form, {
    onUploadProgress: pictureProgress(fileSizes, onPictureProgress),
  });
}

/** Plans the draft for `publishAt` (ISO) instead of publishing it now. */
export async function scheduleSpot({
  api,
  publishAt,
  onPictureProgress,
  ...options
}: PublishSpotOptions & { publishAt: string }): Promise<ScheduledSpot> {
  const { form, fileSizes } = await spotForm(options);
  form.append("publish_at", publishAt);
  return api.spots.schedule(form, {
    onUploadProgress: pictureProgress(fileSizes, onPictureProgress),
  });
}
