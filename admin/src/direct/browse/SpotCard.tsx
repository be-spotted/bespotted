import type { AdminSpot } from "@shared/lib/api/types";
import { spotWebLinkFor } from "@shared/lib/deepLinks";
import { COPY, formatDate } from "../../copy";
import { formatNumber } from "../../format";
import { Badge } from "../../ui/Badge";
import { Card } from "../../ui/Card";
import { TargetActions } from "../TargetActions";
import type { DirectActions } from "../useDirectActions";
import { SpotThumb } from "./SpotThumb";

type Props = { spot: AdminSpot; actions: DirectActions; canBanAccounts: boolean };

// One post as the operator scans it: who and when, the text, its numbers and
// state, then the actions with the destructive ones apart.
export function SpotCard({ spot, actions, canBanAccounts }: Props) {
  const author = spot.isAnonymous ? COPY.browseAnonymous : spot.authorName || spot.authorHandle || spot.authorId;
  return (
    <Card as="article" className="spot-card">
      <div className="spot-card-main">
        <div className="spot-card-text">
          <div className="card-head">
            <strong className="spot-author">{author}</strong>
            {spot.authorHandle && !spot.isAnonymous && spot.authorName ? <span className="muted small">@{spot.authorHandle}</span> : null}
            <span className="item-time">{formatDate(spot.createdAt)}</span>
          </div>
          <div className="row">
            {spot.hidden ? <Badge tone="danger">{COPY.factHiddenYes}</Badge> : null}
            {spot.isMeetup ? (
              <Badge tone="accent">{spot.meetupAt ? `${COPY.browseMeetup} ${formatDate(spot.meetupAt)}` : COPY.browseMeetup}</Badge>
            ) : null}
            {spot.visibility === "followers" ? <Badge>{COPY.browseFollowers}</Badge> : null}
            {spot.authorRestricted ? <Badge tone="danger">{COPY.accountRestricted}</Badge> : null}
            {spot.authorShadowed ? <Badge tone="danger">{COPY.actionsShadowed}</Badge> : null}
          </div>
          {spot.hidden ? <p className="small muted">{COPY.actionsHiddenAt}: {formatDate(spot.hidden.hiddenAt)}</p> : null}
          <p className={spot.content ? "item-content clamp" : "item-content item-content-empty"}>
            {spot.content || COPY.noContent}
          </p>
          <p className="spot-counts small muted num">
            {formatNumber(spot.replyCount)} {COPY.browseReplies} · {formatNumber(spot.likeCount)} {COPY.browseLikes}
            {typeof spot.impressionCount === "number" ? ` · ${formatNumber(spot.impressionCount)} ${COPY.browseImpressions}` : ""}
            {typeof spot.openCount === "number" ? ` · ${formatNumber(spot.openCount)} ${COPY.browseOpens}` : ""}
          </p>
        </div>
        <SpotThumb
          mediaUrl={spot.mediaUrl}
          pictureUrl={spot.imageThumbUrl ?? spot.imageUrl}
          pictureUrls={spot.pictures?.map((picture) => picture.thumbUrl || picture.url)}
        />
      </div>
      <div className="item-foot">
        <TargetActions
          actions={actions}
          canBanAccounts={canBanAccounts}
          hidden={Boolean(spot.hidden)}
          target={{ targetType: "spot", targetId: spot.id }}
          extra={
            spot.hidden ? null : (
              <a className="btn btn-quiet btn-small" href={spotWebLinkFor(spot.id)} target="_blank" rel="noopener noreferrer">
                {COPY.browseOpen}
              </a>
            )
          }
        />
      </div>
    </Card>
  );
}
