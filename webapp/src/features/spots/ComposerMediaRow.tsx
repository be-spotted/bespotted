import {
  mdiCameraOutline,
  mdiChevronLeft,
  mdiChevronRight,
  mdiClose,
  mdiImageMultipleOutline,
  mdiImagePlusOutline,
  mdiRefresh,
} from "@mdi/js";

import type { AppLanguage, PickedMediaAsset } from "@shared/app/types";
import { COMPOSER_PICTURE_COPY } from "@shared/i18n/composerPictureCopy";

import { MdiIcon } from "../../ui/MdiIcon";
import { Button, IconButton, Spinner } from "../../ui/controls";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { PickedMediaPreview } from "./SpotMedia";
import type { ComposerPictures } from "./useComposerPictures";

type TileState = "idle" | "sending" | "checking" | "refused" | "unsent";

function PictureTile({
  asset,
  count,
  index,
  language,
  locked,
  progress,
  row,
  state,
  onRetry,
}: {
  asset: PickedMediaAsset;
  count: number;
  index: number;
  language: AppLanguage;
  locked: boolean;
  progress: number;
  row: ComposerPictures;
  state: TileState;
  onRetry: () => void;
}) {
  const copy = COMPOSER_PICTURE_COPY[language];
  const label = copy.picture(index + 1, count);
  return (
    <figure className={`composer-picture state-${state}`} aria-label={label}>
      <img className="composer-picture-image" src={asset.uri} alt={label} />
      {count > 1 ? <span className="composer-picture-number md-label-small">{index + 1}</span> : null}
      <IconButton icon={mdiClose} size={18} label={copy.remove} className="composer-picture-remove" disabled={locked} onClick={() => row.remove(index)} />
      {count > 1 ? (
        <div className="composer-picture-move">
          <IconButton icon={mdiChevronLeft} size={18} label={copy.moveEarlier} disabled={locked || index === 0} onClick={() => row.move(index, -1)} />
          <IconButton icon={mdiChevronRight} size={18} label={copy.moveLater} disabled={locked || index === count - 1} onClick={() => row.move(index, 1)} />
        </div>
      ) : null}
      {state === "sending" ? (
        <span className="composer-picture-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <span style={{ transform: `scaleX(${progress})` }} />
        </span>
      ) : null}
      {state === "checking" ? (
        <span className="composer-picture-status md-label-small">
          <Spinner size={14} /> {copy.checking}
        </span>
      ) : null}
      {state === "refused" ? <span className="composer-picture-status refused md-label-small">{copy.refused}</span> : null}
      {state === "unsent" ? (
        <IconButton icon={mdiRefresh} size={18} label={copy.retry} className="composer-picture-retry" onClick={onRetry} />
      ) : null}
    </figure>
  );
}

const tileState = (
  index: number,
  progress: number[] | null,
  saving: boolean,
  refusedIndex: number | null,
  retryable: boolean,
): TileState => {
  if (refusedIndex === index) return "refused";
  const sent = progress?.[index];
  if (saving) return sent === undefined ? "idle" : sent < 1 ? "sending" : "checking";
  return retryable && sent !== undefined && sent < 1 ? "unsent" : "idle";
};

// The photo row and, under it, a box of fixed height that holds one picture
// large, several as a grid, or the video. Adding, removing or moving a
// picture changes only what is inside the box.
export function ComposerMediaRow({ ctx }: { ctx: MapCtx }) {
  const { language, t, photoRow: row } = ctx;
  const copy = COMPOSER_PICTURE_COPY[language];
  const count = row.pictures.length;
  const columns = row.limit > 4 ? 3 : 2;
  const cells = count > 1 ? columns * 2 : count;
  const retryable = !!ctx.composerError?.retryable;
  // What is being sent is already fixed, so the row waits for the answer.
  const locked = ctx.saving;
  return (
    <>
      <div className="composer-media-add">
        <div className="composer-media-actions">
          <Button compact icon={mdiImageMultipleOutline} disabled={locked || row.full} onClick={() => void row.choose()}>
            {t.chooseMedia}
          </Button>
          <IconButton
            icon={mdiCameraOutline}
            tone="primary"
            disabled={locked || row.full}
            label={copy.takePhoto}
            onClick={() => void row.takePhoto()}
          />
        </div>
      </div>
      {row.video ? (
        <div className="composer-media-preview">
          <PickedMediaPreview asset={row.video} language={language} className="composer-preview" />
          <IconButton icon={mdiClose} label={t.removeMedia} className="composer-media-remove" disabled={locked} onClick={row.removeVideo} />
        </div>
      ) : count ? (
        <div
          className={`composer-pictures${count > 1 ? " grid" : ""}`}
          style={count > 1 ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
        >
          {Array.from({ length: cells }, (_, index) => {
            const asset = row.pictures[index];
            if (asset) {
              return (
                <PictureTile
                  key={asset.uri}
                  asset={asset}
                  count={count}
                  index={index}
                  language={language}
                  locked={locked}
                  progress={row.progress?.[index] ?? 0}
                  row={row}
                  state={tileState(index, row.progress, ctx.saving, row.refusedIndex, retryable)}
                  onRetry={() => void ctx.publish()}
                />
              );
            }
            return index === count && !row.full ? (
              <button key={`add-${index}`} type="button" className="composer-picture-add" disabled={locked} onClick={() => void row.choose()}>
                <MdiIcon path={mdiImagePlusOutline} size={22} />
                <span className="md-label-small">{copy.addPicture}</span>
              </button>
            ) : (
              <span key={`empty-${index}`} className="composer-picture-empty" aria-hidden="true" />
            );
          })}
        </div>
      ) : null}
    </>
  );
}
