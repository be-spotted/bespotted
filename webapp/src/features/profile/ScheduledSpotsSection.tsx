import { mdiClockOutline } from "@mdi/js";

import type { AppLanguage } from "@shared/app/types";
import { formatPublishAt, SCHEDULE_COPY } from "@shared/features/spots/schedule";
import type { BespottedApi } from "@shared/lib/api/client";
import type { ScheduledSpot } from "@shared/lib/api/types";

import { mediaUrlFor } from "../../lib/media";
import { Alert } from "../../ui/AlertHost";
import { Button } from "../../ui/controls";
import { MdiIcon } from "../../ui/MdiIcon";
import { useScheduledSpots } from "./useScheduledSpots";
import { copyOrOriginal } from "@shared/lib/imageSizes";

// The owner's posts that wait for their publish time, above their published
// posts. Nothing shows when none wait.
export function ScheduledSpotsSection({
  api,
  language,
  onMessage,
  userId,
}: {
  api: BespottedApi;
  language: AppLanguage;
  onMessage: (message: string) => void;
  userId: string;
}) {
  const copy = SCHEDULE_COPY[language];
  const scheduled = useScheduledSpots(api, userId);

  const askCancel = (item: ScheduledSpot) =>
    Alert.alert(copy.cancelTitle, copy.cancelBody, [
      { text: copy.keep, style: "cancel" },
      {
        text: copy.cancelConfirm,
        style: "destructive",
        onPress: async () => {
          const result = await scheduled.cancel(item.id);
          onMessage(
            result === "cancelled"
              ? copy.cancelled
              : result === "published"
                ? copy.alreadyPublished
                : copy.cancelFailed,
          );
        },
      },
    ]);

  if (scheduled.failed) {
    return (
      <div className="scheduled-notice" role="alert">
        <span>{copy.loadFailed}</span>
        <Button compact onClick={scheduled.retry}>
          {copy.retry}
        </Button>
      </div>
    );
  }
  if (!scheduled.items.length) return null;
  return (
    <section className="scheduled-section" aria-label={copy.listTitle}>
      <div className="scheduled-head">
        <h3 className="scheduled-title">{copy.listTitle}</h3>
        <span className="scheduled-help">{copy.listHelp}</span>
      </div>
      <ul className="scheduled-list">
        {scheduled.items.map((item) => {
          const thumb = mediaUrlFor(copyOrOriginal(item.imageUrl, item.imageSmallUrl));
          const when = formatPublishAt(item.publishAt, language);
          return (
            <li key={item.id} className="scheduled-row">
              {thumb ? <img src={thumb} alt="" className="scheduled-thumb" /> : null}
              <div className="scheduled-text">
                <p className="scheduled-caption">{item.caption}</p>
                <span className="scheduled-meta">
                  <MdiIcon path={mdiClockOutline} size={16} />
                  <span>
                    {item.awaitingCheck ? copy.awaitingCheck : copy.publishesAt(when)}
                    {item.isAnonymous ? ` · ${copy.anonymous}` : ""}
                  </span>
                </span>
              </div>
              <Button
                compact
                danger
                ariaLabel={`${copy.cancel}: ${when}`}
                loading={scheduled.cancellingId === item.id}
                disabled={scheduled.cancellingId !== null}
                onClick={() => askCancel(item)}
              >
                {copy.cancel}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
