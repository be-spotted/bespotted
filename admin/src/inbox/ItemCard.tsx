import { useState } from "react";

import {
  itemContent,
  itemContext,
  itemDate,
  itemDetails,
  itemMedia,
  itemStatus,
} from "@shared/features/moderation/inboxModel";
import { quickDecision } from "@shared/features/moderation/quickDecision";
import type { ModerationInboxItem, ModerationInboxTab } from "@shared/features/moderation/types";
import { resolveMediaUrl } from "@shared/lib/mediaUrl";

import { API_URL } from "../config";
import { COPY, formatDate } from "../copy";
import { DecisionForm } from "../decision/DecisionForm";
import { QuickBar } from "../decision/QuickBar";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Notice } from "../ui/States";
import { FactList, Media } from "./ItemParts";
import { itemFacts, itemLinks } from "./itemFacts";
import type { ItemActions } from "./useItemActions";

type Props = {
  actions: ItemActions;
  canBanAccounts: boolean;
  id: string;
  item: ModerationInboxItem;
  tab: ModerationInboxTab;
};

// The content under review is the largest thing on the card; the reason,
// ids and times sit under it in smaller, quieter text, and the decision last.
export function ItemCard({ actions, canBanAccounts, id, item, tab }: Props) {
  const [open, setOpen] = useState(false);
  const busy = actions.pendingId !== null;
  const pending = actions.pendingId === id;
  const error = actions.errors.get(id);
  const media = resolveMediaUrl(itemMedia(item), API_URL);
  const details = itemDetails(item, COPY);
  const decision = open ? null : quickDecision(item, tab);
  const authorRestricted = "targetAuthorRestricted" in item && item.targetAuthorRestricted === true;
  const content = itemContent(item, COPY);
  const openFeedback = !open && tab === "feedback" && "status" in item && (item.status === "pending" || item.status === "reviewing");
  const toggle = (
    <Button variant="quiet" small aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? COPY.closeForm : COPY.openForm}
    </Button>
  );

  return (
    <Card as="article" busy={pending}>
      <div className="card-head">
        <Badge tone="outline">{itemStatus(item, COPY)}</Badge>
        {authorRestricted ? (
          <Badge tone="danger">
            {"targetAuthorShadowed" in item && item.targetAuthorShadowed ? COPY.accountShadowed : COPY.accountRestricted}
          </Badge>
        ) : null}
        <span className="item-time">{formatDate(itemDate(item))}</span>
      </div>
      <p className={content ? "item-content" : "item-content item-content-empty"}>{content || COPY.noContent}</p>
      {media ? <Media url={media} /> : null}
      <p className="item-reason">{itemContext(item, tab, COPY)}</p>
      {details ? <p className="item-details">{details}</p> : null}
      {tab === "reports" && !canBanAccounts && "targetType" in item && item.targetType === "user" ? (
        <p className="muted small">{COPY.reportedUserHint}</p>
      ) : null}
      <FactList facts={itemFacts(item, tab, COPY)} />
      {itemLinks(item, tab, COPY).length > 0 ? (
        <div className="item-links">
          {itemLinks(item, tab, COPY).map((link) => (
            <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>
          ))}
        </div>
      ) : null}
      <div className="item-foot">
        {error ? <Notice tone="error">{error}</Notice> : null}
        {decision ? (
          <QuickBar
            busy={busy}
            decision={decision}
            id={id}
            extra={toggle}
            onDecide={(verdict, ground) => actions.quick(tab, item, id, decision, verdict, ground)}
          />
        ) : null}
        {open ? (
          <DecisionForm
            canBanAccounts={canBanAccounts}
            id={id}
            item={item}
            pending={pending}
            tab={tab}
            onRun={async (draft) => {
              const saved = await actions.review(tab, item, id, draft);
              if (saved) setOpen(false);
              return saved;
            }}
          />
        ) : null}
        {!decision ? (
          <div className="action-row">
            {openFeedback ? (
              <Button variant="primary" disabled={busy} onClick={() => void actions.resolveFeedback(item, id)}>{COPY.feedbackOk}</Button>
            ) : null}
            {toggle}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
