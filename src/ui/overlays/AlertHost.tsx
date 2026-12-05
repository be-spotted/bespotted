import React, { useEffect, useState } from "react";

import type { AppLanguage } from "../../app/types";
import { UI_COPY } from "../../i18n/copyUi";
import { ListRow } from "../lists/ListRow";
import { space } from "../tokens/webTokens";
import { alertLayout, attachAlertHost, type AlertButton, type AlertRequest } from "./alertQueue";
import { Dialog, DialogList, DialogText } from "./Dialog";

// webapp/src/ui/AlertHost.tsx: Alert.alert opens the one Dialog instead of
// the system alert. Back and a tap on the scrim close it without a choice.
export function AlertHost({ language }: { language: AppLanguage }) {
  const [queue, setQueue] = useState<AlertRequest[]>([]);
  const current = queue[0] ?? null;

  useEffect(() => attachAlertHost((request) => setQueue((items) => [...items, request])), []);

  if (!current) return null;
  const close = () => setQueue((items) => items.slice(1));
  const choose = (button: AlertButton) => {
    close();
    void button.onPress?.();
  };
  const buttons = current.buttons.length ? current.buttons : [{ text: UI_COPY[language].uiOk }];
  const layout = alertLayout(buttons);
  const asAction = (button: AlertButton) => ({
    label: button.text,
    danger: button.style === "destructive",
    onPress: () => choose(button),
  });

  return (
    <Dialog
      key={current.id}
      role="alertdialog"
      title={current.title}
      onClose={close}
      primary={layout.primary ? asAction(layout.primary) : undefined}
      secondary={layout.cancel ? asAction(layout.cancel) : undefined}
    >
      {current.message ? <DialogText>{current.message}</DialogText> : null}
      {layout.listed.length ? (
        <DialogList>
          {layout.listed.map((button) => (
            <ListRow key={button.text} title={button.text} centered insetStart={space[5]} onOpen={() => choose(button)} />
          ))}
        </DialogList>
      ) : null}
    </Dialog>
  );
}
