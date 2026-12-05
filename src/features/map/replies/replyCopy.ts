import type { AppLanguage } from "../../../app/types";

export const REPLY_COPY = {
  pl: {
    edit: "Edytuj",
    editReply: "Edytuj odpowiedź",
    editing: "Edytujesz odpowiedź",
    edited: "edytowano",
    save: "Zapisz",
    editFailed: "Nie udało się zapisać odpowiedzi.",
    delete: "Usuń",
    deleteReply: "Usuń odpowiedź",
    deleteConfirmTitle: "Usunąć tę odpowiedź?",
    deleteConfirmBody:
      "Odpowiedź i odpowiedzi pod nią zostaną trwale usunięte. Tej operacji nie można cofnąć.",
    deleted: "Odpowiedź usunięta.",
    deleteFailed: "Nie udało się usunąć odpowiedzi.",
  },
  en: {
    edit: "Edit",
    editReply: "Edit reply",
    editing: "Editing your reply",
    edited: "edited",
    save: "Save",
    editFailed: "Could not save the reply.",
    delete: "Delete",
    deleteReply: "Delete reply",
    deleteConfirmTitle: "Delete this reply?",
    deleteConfirmBody:
      "The reply and the answers under it will be permanently deleted. This cannot be undone.",
    deleted: "Reply deleted.",
    deleteFailed: "Could not delete the reply.",
  },
} satisfies Record<AppLanguage, Record<string, string>>;

export type ReplyCopy = (typeof REPLY_COPY)[AppLanguage];
