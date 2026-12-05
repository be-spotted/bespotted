import { resolveMediaUrl } from "@shared/lib/mediaUrl";

import { API_URL } from "../config";
import { COPY } from "../copy";
import { FactList, Media } from "../inbox/ItemParts";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import type { ItemFact } from "../inbox/itemFacts";
import { TargetActions } from "./TargetActions";
import type { DirectActions, DirectTarget } from "./useDirectActions";

type Props = {
  actions: DirectActions;
  canBanAccounts: boolean;
  content: string;
  facts: ItemFact[];
  hidden: boolean | null;
  link: string | null;
  mediaUrl: string | null | undefined;
  open: boolean;
  target: DirectTarget;
  onToggle: () => void;
};

export function TargetCard({ actions, canBanAccounts, content, facts, hidden, link, mediaUrl, open, target, onToggle }: Props) {
  const media = resolveMediaUrl(mediaUrl, API_URL);
  return (
    <Card as="article">
      <div className="card-head">
        <Badge tone="outline">{target.targetType === "spot" ? COPY.actionsTypeSpot : COPY.actionsTypeReply}</Badge>
        {hidden === true ? <Badge tone="danger">{COPY.factHiddenYes}</Badge> : null}
      </div>
      {content ? <p className="item-content">{content}</p> : null}
      {media ? <Media url={media} /> : null}
      <FactList facts={facts} />
      {link ? (
        <div className="item-links">
          <a href={link} target="_blank" rel="noreferrer noopener">{COPY.openPost}</a>
        </div>
      ) : null}
      <div className="item-foot">
        {open ? (
          <TargetActions actions={actions} canBanAccounts={canBanAccounts} hidden={hidden} target={target} />
        ) : (
          <div className="action-row">
            <Button onClick={onToggle}>{COPY.actionsChoose}</Button>
          </div>
        )}
      </div>
    </Card>
  );
}
