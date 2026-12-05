import { useCallback, useRef } from "react";

import type { AppLanguage } from "../../app/types";
import type { BespottedApi } from "../../lib/api/client";
import { MODERATION_APPEAL_EMAIL } from "../map/notifications/notificationInbox";
import { accountRestrictionDialog } from "./accountRestrictionCopy";

type AlertButton = { text: string; style?: "cancel" | "default" | "destructive"; onPress?: () => void };

export type AccountRestrictionDialogInput = {
  language: AppLanguage;
  alert: (title: string, message: string, buttons: AlertButton[]) => void;
  openUrl: (url: string) => void;
};

// One failed write often comes with a few more (a retry, a parallel request),
// so the statement opens once per burst.
const REPEAT_AFTER_MS = 4000;

// A write refused because the account is banned opens its statement of
// reasons. A shadowban or a lifted ban returns none, so nothing opens.
export function useAccountRestrictionDialog({ language, alert, openUrl }: AccountRestrictionDialogInput) {
  const lastShown = useRef(0);
  return useCallback(
    async (api: BespottedApi) => {
      const now = Date.now();
      if (now - lastShown.current < REPEAT_AFTER_MS) return;
      lastShown.current = now;
      try {
        const restriction = await api.account.restriction();
        if (!restriction) return;
        const dialog = accountRestrictionDialog(restriction, language, MODERATION_APPEAL_EMAIL);
        alert(dialog.title, dialog.message, [
          { text: dialog.closeLabel, style: "cancel" },
          { text: dialog.appealLabel, onPress: () => openUrl(dialog.appealUrl) },
        ]);
      } catch {
        // The write error itself is still shown where it happened.
      }
    },
    [alert, language, openUrl],
  );
}
