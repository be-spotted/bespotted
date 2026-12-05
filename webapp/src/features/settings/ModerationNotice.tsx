import { useId, useState } from "react";

import type { AppLanguage, NotificationItem } from "@shared/app/types";
import {
  MODERATION_APPEAL_EMAIL,
  moderationAppealUrl,
  moderationNoticeText,
} from "@shared/features/map/notifications/notificationInbox";
import { NOTIFICATIONS_COPY } from "@shared/i18n/notificationsCopy";

import { IconAvatar } from "../../ui/IconAvatar";

// A moderation notice scans like any notification: the title, the date and
// one line of the decision. A tap opens the rest in place, the whole statement
// the law asks for, as short lines: the decision, its ground and how it was
// found (each its own sentence), then labelled lines for the quoted content,
// how to appeal and the reference. Nothing is dropped, it is one tap deeper.
export function ModerationNotice({
  item,
  language,
  timestamp,
  icon,
  unread,
  onExpand,
  onOpenPost,
}: {
  item: NotificationItem;
  language: AppLanguage;
  timestamp: string;
  icon: string;
  unread: boolean;
  onExpand: () => void;
  onOpenPost: () => void;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const text = moderationNoticeText(item, language);
  if (!text) return null;
  const info = item.moderation;
  const copy = NOTIFICATIONS_COPY[language];
  return (
    <div className={`notification-notice${unread ? " unread" : ""}${open ? " open" : ""}`}>
      <button
        type="button"
        className="notification-row"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => {
          if (!open) onExpand();
          setOpen(!open);
        }}
      >
        <IconAvatar icon={icon} size={40} />
        <span className="notification-text">
          <span className="notification-title">
            <span className="notification-headline"><span className="notification-actor">{text.title}</span></span>
            <span className="notification-date">{timestamp}</span>
            {unread ? <span className="notification-unread" aria-hidden="true" /> : null}
          </span>
          <span className="notification-caption">{text.parts[0]}</span>
        </span>
      </button>
      <div id={detailsId} className="notification-details" hidden={!open}>
        {text.parts.slice(1).map((part) => (
          <p key={part} className="notification-statement-line">{part}</p>
        ))}
        {(info?.preview && !text.quoted) || text.appeal || (text.referenceLabel && info?.reference) ? (
          <dl className="notification-facts">
            {info?.preview && !text.quoted ? (
              <>
                <dt>{copy.content}</dt>
                <dd className="notification-notice-preview">{`„${info.preview}”`}</dd>
              </>
            ) : null}
            {text.appeal ? (
              <>
                <dt>{copy.appeal}</dt>
                <dd className="notification-notice-body">
                  {text.appeal.lead}
                  <a href={moderationAppealUrl(item, language)}>{MODERATION_APPEAL_EMAIL}</a>
                  {text.appeal.tail}
                </dd>
              </>
            ) : null}
            {text.referenceLabel && info?.reference ? (
              <>
                <dt>{text.referenceLabel.replace(/[:\s]+$/, "")}</dt>
                <dd className="notification-reference-id">{info.reference}</dd>
              </>
            ) : null}
          </dl>
        ) : null}
        {text.openPost ? (
          <button type="button" className="notification-notice-action" onClick={onOpenPost}>
            {text.openPost}
          </button>
        ) : null}
      </div>
    </div>
  );
}
