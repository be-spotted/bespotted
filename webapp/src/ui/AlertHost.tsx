import { useEffect, useState } from "react";

import { Dialog } from "./Dialog";
import { ListRow } from "./ListRow";

export type AlertButton = {
  text: string;
  style?: "cancel" | "destructive" | "default";
  onPress?: () => void | Promise<void>;
};

type AlertRequest = {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  persisted?: boolean;
};

const PERSISTED_ALERT_KEY = "bespotted.alert.persisted.v1";
let persistedAlertRestored = false;

const readPersistedAlert = (): { title: string; message: string } | null => {
  try {
    const raw = window.sessionStorage.getItem(PERSISTED_ALERT_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed &&
      typeof parsed === "object" &&
      typeof (parsed as { title?: unknown }).title === "string" &&
      typeof (parsed as { message?: unknown }).message === "string"
      ? (parsed as { title: string; message: string })
      : null;
  } catch {
    return null;
  }
};

const forgetPersistedAlert = () => {
  try {
    window.sessionStorage.removeItem(PERSISTED_ALERT_KEY);
  } catch {
    // Storage blocked: the alert simply does not survive a reload.
  }
};

let pushAlert: ((request: AlertRequest) => void) | null = null;
let nextId = 1;

// Same call shape as React Native's Alert.alert so ported controllers stay 1:1.
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    pushAlert?.({
      id: nextId++,
      title,
      message,
      buttons: buttons?.length ? buttons : [{ text: "OK" }],
    });
  },
  // Survives a page reload, such as the one sign-out does, until it is closed.
  alertAcrossReload(title: string, message: string) {
    try {
      window.sessionStorage.setItem(PERSISTED_ALERT_KEY, JSON.stringify({ title, message }));
    } catch {
      // Storage blocked: still show it now.
    }
    pushAlert?.({ id: nextId++, title, message, buttons: [{ text: "OK" }], persisted: true });
  },
};

export function AlertHost() {
  const [queue, setQueue] = useState<AlertRequest[]>([]);
  const current = queue[0] ?? null;

  useEffect(() => {
    pushAlert = (request) => setQueue((items) => [...items, request]);
    const persisted = persistedAlertRestored ? null : readPersistedAlert();
    persistedAlertRestored = true;
    if (persisted) {
      setQueue((items) => [
        ...items,
        { id: nextId++, ...persisted, buttons: [{ text: "OK" }], persisted: true },
      ]);
    }
    return () => {
      pushAlert = null;
    };
  }, []);

  const close = () => {
    if (current?.persisted) forgetPersistedAlert();
    setQueue((items) => items.slice(1));
  };

  if (!current) return null;
  const choose = (button: AlertButton) => {
    close();
    void button.onPress?.();
  };
  const choices = current.buttons.filter((button) => button.style !== "cancel");
  const cancel = current.buttons.find((button) => button.style === "cancel");
  const asAction = (button: AlertButton) => ({
    label: button.text,
    danger: button.style === "destructive",
    onClick: () => choose(button),
  });
  // More than one choice (a report reason) is a list of rows in the body.
  const listed = choices.length > 1;

  return (
    <Dialog
      key={current.id}
      role="alertdialog"
      title={current.title}
      history
      onClose={close}
      primary={!listed && choices[0] ? asAction(choices[0]) : undefined}
      secondary={cancel ? asAction(cancel) : undefined}
    >
      {current.message ? <p className="dialog-text">{current.message}</p> : null}
      {listed ? (
        <div className="dialog-list">
          {choices.map((button) => (
            <ListRow key={button.text} title={button.text} chevron onOpen={() => choose(button)} />
          ))}
        </div>
      ) : null}
    </Dialog>
  );
}
