import type { AppLanguage, NotificationItem } from "../../../app/types";
import { eventWhenLabel } from "../../spots/eventTime";

export const EVENT_REMINDER_KIND = "event_reminder";

const REMINDER_COPY = {
  pl: { title: "Zapisane wydarzenie", soon: "Zaczyna się za godzinę" },
  en: { title: "Saved event", soon: "Starts in an hour" },
} satisfies Record<AppLanguage, { title: string; soon: string }>;

export const isEventReminder = (item: Pick<NotificationItem, "kind">) =>
  item.kind === EVENT_REMINDER_KIND;

/** The row title. The list keeps the row for hours, so it does not say "in an hour". */
export const eventReminderTitle = (language: AppLanguage) => REMINDER_COPY[language].title;

/** "dziś 18:00", from the post itself, so an edited time shows the new one. */
export const eventReminderText = (item: NotificationItem, language: AppLanguage, now: number) =>
  (item.spot && eventWhenLabel(item.spot, language, now)) || REMINDER_COPY[language].soon;
