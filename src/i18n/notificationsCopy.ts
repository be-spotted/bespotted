import type { AppLanguage } from "../app/types";

export const NOTIFICATIONS_COPY: Record<
  AppLanguage,
  Record<
    "close" | "refresh" | "dismiss" | "clearAll" | "clearTitle" | "clearMessage" | "clearConfirm" | "failed" | "content" | "appeal",
    string
  >
> = {
  pl: {
    close: "Zamknij powiadomienia",
    refresh: "Odśwież powiadomienia",
    dismiss: "Usuń powiadomienie",
    clearAll: "Wyczyść wszystkie",
    clearTitle: "Wyczyścić powiadomienia?",
    clearMessage: "Wszystkie powiadomienia znikną z listy. Tego nie da się cofnąć.",
    clearConfirm: "Wyczyść",
    failed: "Nie udało się usunąć powiadomienia.",
    content: "Treść",
    appeal: "Odwołanie",
  },
  en: {
    close: "Close notifications",
    refresh: "Refresh notifications",
    dismiss: "Remove notification",
    clearAll: "Clear all",
    clearTitle: "Clear notifications?",
    clearMessage: "All notifications will be removed from the list. This can't be undone.",
    clearConfirm: "Clear",
    failed: "Could not remove the notification.",
    content: "Content",
    appeal: "Appeal",
  },
};
